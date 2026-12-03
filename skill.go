package main

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

const skillRoot = "skills/show-me"

func installSkill(cwd, command string, a args) error {
	directory := ".agents"
	if command == "skill" {
		const usage = "Usage: showme skill install <claude|codex|opencode|cursor|gemini|copilot> [--project]"
		if len(a.pos) != 2 || a.pos[0] != "install" {
			return errors.New(usage)
		}
		switch a.pos[1] {
		case "claude":
			directory = ".claude"
		case "codex":
		case "opencode":
			directory = ".opencode"
			if !a.has("project") {
				directory = filepath.Join(".config", "opencode")
			}
		case "cursor":
			directory = ".cursor"
		case "gemini":
			directory = ".gemini"
		case "copilot":
			directory = ".copilot"
			if a.has("project") {
				directory = ".github"
			}
		default:
			return fmt.Errorf("Unknown skill agent %q. %s", a.pos[1], usage)
		}
	}
	base := a.flags["dir"]
	if base != "" {
		base = resolve(cwd, base)
	} else {
		base = cwd
		if !a.has("project") {
			home, err := os.UserHomeDir()
			if err != nil {
				return err
			}
			base = home
		}
		base = filepath.Join(base, directory, "skills", "show-me")
	}
	err := fs.WalkDir(cliFiles, skillRoot, func(name string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		content, err := cliFiles.ReadFile(name)
		if err != nil {
			return err
		}
		target := filepath.Join(base, filepath.FromSlash(strings.TrimPrefix(name, skillRoot+"/")))
		if err := os.MkdirAll(filepath.Dir(target), 0755); err != nil {
			return err
		}
		return os.WriteFile(target, content, 0644)
	})
	if err != nil {
		return err
	}
	fmt.Println(base)
	return nil
}
