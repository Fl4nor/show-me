package main

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"sync"

	"go.yaml.in/yaml/v3"
)

//go:embed internal/manifest/schema.json
var manifestSchemaJSON []byte

type object map[string]any

type schema struct {
	Type                 string
	Const                string
	Enum                 []string
	Default              any
	Required             []string
	Properties           map[string]*schema
	Items                *schema
	OneOf, AnyOf         []*schema
	PropertyNames        *schema
	AdditionalProperties *schema
	Minimum, Maximum     *float64
	MinItems, MaxItems   int
	MinLength            int
	Pattern              string
}

func (s *schema) UnmarshalJSON(data []byte) error {
	type plain schema
	var raw struct {
		*plain
		Type       json.RawMessage `json:"type"`
		Additional json.RawMessage `json:"additionalProperties"`
	}
	raw.plain = (*plain)(s)
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}
	if len(raw.Type) > 0 {
		if raw.Type[0] == '[' {
			var types []string
			if err := json.Unmarshal(raw.Type, &types); err != nil {
				return err
			}
			for _, kind := range types {
				s.AnyOf = append(s.AnyOf, &schema{Type: kind})
			}
		} else if err := json.Unmarshal(raw.Type, &s.Type); err != nil {
			return err
		}
	}
	if len(raw.Additional) > 0 && raw.Additional[0] == '{' {
		return json.Unmarshal(raw.Additional, &s.AdditionalProperties)
	}
	return nil
}

var readSchema = sync.OnceValue(func() *schema {
	var rule schema
	if err := json.Unmarshal(manifestSchemaJSON, &rule); err != nil {
		panic(err)
	}
	return &rule
})

var localScheme = regexp.MustCompile(`(?i)^[a-z][a-z\d+.-]*://`)

func (s *schema) validate(value any, path string) (any, error) {
	fail := func(message string) (any, error) {
		return nil, fmt.Errorf("%s: %s", path, message)
	}
	if len(s.OneOf) > 0 {
		kind, _ := value.(map[string]any)
		for _, option := range s.OneOf {
			if kind["type"] == option.Properties["type"].Const {
				return option.validate(value, path)
			}
		}
		return fail("Unknown section type")
	}
	if len(s.AnyOf) > 0 {
		for _, option := range s.AnyOf {
			if checked, err := option.validate(value, path); err == nil {
				return checked, nil
			}
		}
		return fail("Unexpected value type")
	}
	switch s.Type {
	case "object":
		input, ok := value.(map[string]any)
		if !ok {
			return fail("Expected an object")
		}
		for _, key := range s.Required {
			if _, present := input[key]; !present {
				return fail("Missing " + key)
			}
		}
		result := make(object)
		for key, child := range input {
			rule := s.Properties[key]
			if rule == nil {
				rule = s.AdditionalProperties
				if rule == nil {
					return fail("Unrecognized key: " + key)
				}
				if s.PropertyNames != nil {
					if len(key) < s.PropertyNames.MinLength {
						return fail("Expected a non-empty property name")
					}
				}
			}
			checked, err := rule.validate(child, path+"."+key)
			if err != nil {
				return nil, err
			}
			result[key] = checked
		}
		for key, rule := range s.Properties {
			if _, present := result[key]; !present && rule.Default != nil {
				result[key] = rule.Default
			}
		}
		return result, nil
	case "array":
		input, ok := value.([]any)
		if !ok || len(input) < s.MinItems {
			return fail(fmt.Sprintf("Expected an array with at least %d items", s.MinItems))
		}
		if s.MaxItems > 0 && len(input) > s.MaxItems {
			return fail(fmt.Sprintf("Expected at most %d items", s.MaxItems))
		}
		result := make([]any, len(input))
		for i, child := range input {
			checked, err := s.Items.validate(child, fmt.Sprintf("%s.%d", path, i))
			if err != nil {
				return nil, err
			}
			result[i] = checked
		}
		return result, nil
	case "string":
		input, ok := value.(string)
		if !ok {
			return fail("Expected a string")
		}
		key := path[strings.LastIndex(path, ".")+1:]
		local := key == "path" || key == "logFile" || key == "checksFile" ||
			((key == "before" || key == "after") && s.MinLength == 1)
		if local && (strings.ContainsRune(input, 0) || localScheme.MatchString(input)) {
			return fail("Expected a local filesystem path")
		}
		if s.MinLength > 0 && !local {
			input = strings.TrimSpace(input)
		}
		if len(input) < s.MinLength {
			return fail("Expected a non-empty string")
		}
		if s.Const != "" && input != s.Const || len(s.Enum) > 0 && !slices.Contains(s.Enum, input) {
			return fail("Unexpected value " + input)
		}
		if s.Pattern != "" && !regexp.MustCompile(s.Pattern).MatchString(input) {
			return fail("Invalid ISO datetime")
		}
		return input, nil
	case "boolean":
		if _, ok := value.(bool); !ok {
			return fail("Expected a boolean")
		}
	case "null":
		if value != nil {
			return fail("Expected null")
		}
	case "number", "integer":
		var number float64
		switch n := value.(type) {
		case int:
			number = float64(n)
		case int64:
			number = float64(n)
		case uint64:
			number = float64(n)
		case float64:
			number = n
		default:
			return fail("Expected a number")
		}
		if math.IsNaN(number) || math.IsInf(number, 0) || s.Type == "integer" && math.Trunc(number) != number ||
			s.Minimum != nil && number < *s.Minimum || s.Maximum != nil && number > *s.Maximum {
			return fail("Number outside the allowed range")
		}
		return number, nil
	default:
		panic("unsupported schema type " + s.Type)
	}
	return value, nil
}

func (o object) text(key string) string {
	value, _ := o[key].(string)
	return value
}

func (o object) obj(key string) object {
	value, _ := o[key].(object)
	return value
}

func (o object) list(key string) []any {
	value, _ := o[key].([]any)
	return value
}

func (o object) number(key string) float64 {
	value, _ := o[key].(float64)
	return value
}

func (o object) boolean(key string) bool {
	value, _ := o[key].(bool)
	return value
}

var webSource = regexp.MustCompile(`(?i)^https?://[^\s/\\?#]+(?:[/?#][^\s\\]*)?$`)

func validateResearchSource(source object, prefix string) error {
	href, path := source.text("url"), source.text("path")
	if href != "" {
		u, err := url.Parse(href)
		if err != nil || !webSource.MatchString(href) || u.Hostname() == "" || u.User != nil {
			return fmt.Errorf("%s.url: expected an HTTP(S) URL", prefix)
		}
	}
	lines := source.list("lines")
	if path == "" && (href == "" || len(lines) > 0 || source.text("revision") != "") {
		return fmt.Errorf("%s: supply a URL or a repository path, and use lines and revision with a path", prefix)
	}
	if path != "" {
		for _, part := range strings.Split(path, "/") {
			if part == "" || part == "." || part == ".." || strings.ContainsAny(part, `\:`) {
				return fmt.Errorf("%s.path: expected a repository-relative path", prefix)
			}
		}
	}
	if len(lines) == 2 && lines[1].(float64) < lines[0].(float64) {
		return fmt.Errorf("%s.lines: expected a line range in ascending order", prefix)
	}
	return nil
}

func validateDataSection(section object, path string) error {
	columns := section.list("columns")
	for i, raw := range section.list("rows") {
		row := raw.([]any)
		if len(row) != len(columns) {
			return fmt.Errorf("%s.rows.%d: expected one value per column", path, i)
		}
		for j, cell := range row {
			kind := columns[j].(object).text("type")
			_, number := cell.(float64)
			if cell != nil && number != (kind == "number") {
				return fmt.Errorf("%s.rows.%d.%d: expected %s or null", path, i, j, kind)
			}
		}
	}
	return nil
}

func parseManifest(data any) (object, error) {
	value, err := readSchema().validate(data, "manifest")
	if err != nil {
		return nil, err
	}
	manifest := value.(object)
	sources := manifest.obj("sources")
	for id, source := range sources {
		if err := validateResearchSource(source.(object), "sources."+id); err != nil {
			return nil, err
		}
	}
	for index, item := range manifest.list("sections") {
		section := item.(object)
		path := fmt.Sprintf("sections.%d", index)
		for i, ref := range section.list("sourceRefs") {
			if sources.obj(ref.(string)) == nil {
				return nil, fmt.Errorf("%s.sourceRefs.%d: unknown source %s", path, i, ref)
			}
		}
		message := ""
		switch section.text("type") {
		case "article":
			if len(section.list("paragraphs"))+len(section.list("bullets"))+len(section.list("steps"))+len(section.list("callouts")) == 0 {
				message = "supply paragraphs, bullets, steps, or callouts"
			}
		case "data":
			if err := validateDataSection(section, path); err != nil {
				return nil, err
			}
		case "acceptance-criteria":
			for row, raw := range section.list("items") {
				for i, rawLink := range raw.(object).list("evidence") {
					link := rawLink.(object)
					hasPath, hasSection := link.text("path") != "", link.text("section") != ""
					check, file := link.text("check") != "", link.text("file") != ""
					if hasPath == hasSection || hasPath && (check || file) || check && file || link.number("hunk") > 0 && !file {
						return nil, fmt.Errorf("%s.items.%d.evidence.%d: use path or section, with a check or file selector and an optional hunk for file", path, row, i)
					}
				}
			}
		case "image-compare", "video-compare", "audio-compare":
			if section["before"] == nil && section["after"] == nil {
				message = "supply at least one media file"
			}
		case "diagram":
			if section["code"] == nil && section["path"] == nil {
				message = "supply either inline code or a local path"
			}
		case "diagram-compare":
			if section["before"] == nil && section["after"] == nil {
				message = "supply at least one diagram side"
			}
			for _, name := range []string{"before", "after"} {
				side := section.obj(name)
				if side != nil && side["code"] == nil && side["path"] == nil {
					return nil, fmt.Errorf("%s.%s: supply either inline code or a local path", path, name)
				}
			}
		case "test-results":
			if section["items"] == nil && section["checksFile"] == nil {
				message = "supply items or checksFile"
			}
		}
		if message != "" {
			return nil, fmt.Errorf("%s: %s", path, message)
		}
	}
	return manifest, nil
}

func parseChecks(data []byte) ([]any, error) {
	var raw map[string]any
	if err := json.Unmarshal(data, &raw); err != nil {
		return nil, err
	}
	for key := range raw {
		if key != "version" && key != "checks" {
			return nil, errors.New("checks: unrecognized key " + key)
		}
	}
	if version, exists := raw["version"]; exists && version != float64(1) {
		return nil, errors.New("version: expected 1")
	}
	options := readSchema().Properties["sections"].Items.OneOf
	checks, err := options[len(options)-1].Properties["items"].validate(raw["checks"], "checks")
	if err != nil {
		return nil, err
	}
	return checks.([]any), nil
}

func decodeManifest(source []byte, isJSON bool) (any, error) {
	var value any
	if isJSON {
		err := json.Unmarshal(source, &value)
		return value, err
	}
	var document yaml.Node
	decoder := yaml.NewDecoder(bytes.NewReader(source))
	if err := decoder.Decode(&document); err != nil {
		return nil, err
	}
	var extra yaml.Node
	if err := decoder.Decode(&extra); !errors.Is(err, io.EOF) {
		if err == nil {
			return nil, errors.New("manifest: expected a single YAML document")
		}
		return nil, err
	}
	// The CLI treats plain ISO dates as strings, including metadata timestamps.
	var keepDates func(*yaml.Node)
	keepDates = func(node *yaml.Node) {
		if node.Tag == "!!timestamp" {
			node.Tag = "!!str"
		}
		for _, child := range node.Content {
			keepDates(child)
		}
	}
	keepDates(&document)
	err := document.Decode(&value)
	return value, err
}
