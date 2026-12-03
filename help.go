package main

import (
	"errors"
	"fmt"
	"os"
	"strings"

	"charm.land/lipgloss/v2"
)

type helpCommand struct {
	name, description string
	usage             []string
}

var helpGroups = []struct {
	title    string
	commands []helpCommand
}{
	{"Reports", []helpCommand{
		{"render", "Build an HTML report from a manifest", []string{"render <manifest.yaml|manifest.json> [--open|--no-open] [--portable]"}},
		{"browse", "Browse reports or list them as JSON", []string{"browse [--json]"}},
		{"view", "Open a report with access to original evidence", []string{"view <index.html>"}},
		{"hub", "Rebuild and open the HTML report index", []string{"hub [--no-open]"}},
	}},
	{"Evidence", []helpCommand{
		{"verify", "Run a command and capture its result", []string{"verify --cmd \"<command>\" [--name <label>] [--out <checks.json>] [--append]", "verify --cmd \"<command>\" [--name <label>] [--no-open] [--portable]"}},
		{"diff", "Report Git changes", []string{"diff [--base <revision>] [--layout unified|split] [--untracked] [--no-open] [--portable]"}},
		{"tree", "Report the directory structure", []string{"tree [directory] [--depth <1–10>] [--no-open] [--portable]"}},
		{"worktrees", "Report Git worktree status", []string{"worktrees [--no-open] [--portable]"}},
		{"image", "Compare two images", []string{"image <before> <after> [--no-open] [--portable]"}},
		{"video", "Compare two videos", []string{"video <before> <after> [--no-open] [--portable]"}},
		{"audio", "Compare two audio files", []string{"audio <before> <after> [--no-open] [--portable]"}},
	}},
	{"Tools", []helpCommand{
		{"skill", "Read or install the bundled agent skill", []string{"skill show [references/evidence.md]", "skill install <claude|codex|opencode|cursor|gemini|copilot> [--project]", "install-skill [--project] [--dir <path>]"}},
		{"schema", "Print the report manifest JSON Schema", []string{"schema"}},
		{"update", "Install the latest stable GitHub release", []string{"update"}},
		{"version", "Print the installed version", []string{"version", "--version"}},
		{"help", "Show help for a command or report section", []string{"help [command|section-type]", "<command> --help"}},
	}},
}

func showTopic(topic string) error {
	if !strings.ContainsAny(topic, "/\\") {
		err := printFile("tests/fixtures/sections/" + topic + ".txt")
		if !errors.Is(err, os.ErrNotExist) {
			return err
		}
	}
	return showHelp(topic)
}

func showHelp(topic string) error {
	var output strings.Builder
	heading := lipgloss.NewStyle().Bold(true)
	if topic == "" {
		fmt.Fprintln(&output, heading.Render("Show Me")+" · HTML reports with evidence")
		fmt.Fprintln(&output, "\n  showme <command> [options]")
		for _, group := range helpGroups {
			fmt.Fprintln(&output, "\n"+heading.Render(group.title))
			for _, command := range group.commands {
				fmt.Fprintf(&output, "  %-10s %s\n", command.name, command.description)
			}
		}
		fmt.Fprintln(&output, "\nshowme <command> --help  ·  showme help <section-type>")
	} else {
		switch topic {
		case "--version":
			topic = "version"
		case "install-skill":
			topic = "skill"
		}
		for _, group := range helpGroups {
			for _, command := range group.commands {
				if command.name != topic {
					continue
				}
				fmt.Fprintln(&output, heading.Render("showme "+command.name)+" · "+command.description)
				fmt.Fprintln(&output, "\n"+heading.Render("Usage"))
				for _, usage := range command.usage {
					fmt.Fprintln(&output, "  showme "+usage)
				}
			}
		}
		if output.Len() == 0 {
			return fmt.Errorf("no help for %q. Run showme --help", topic)
		}
	}
	_, err := lipgloss.Print(output.String())
	return err
}
