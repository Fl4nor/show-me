package main

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"text/tabwriter"
)

type helpRow struct {
	label, description string
}

type helpCommand struct {
	name, description string
	usage             []string
	arguments, flags  []helpRow
}

var (
	helpFlag    = helpRow{"--help, -h", "Show help information"}
	noOpenFlag  = helpRow{"--no-open", "Keep the report closed"}
	reportFlags = []helpRow{noOpenFlag, {"--portable", "Write portable.html with up to 16 MiB of embedded evidence"}}
	compareArgs = []helpRow{{"before string", "Path to the original file"}, {"after string", "Path to the updated file"}}
)

var helpCommands = []helpCommand{
	{
		name: "render", description: "Build an HTML report from an evidence manifest",
		usage:     []string{"render [flags] <manifest.yaml|manifest.json>"},
		arguments: []helpRow{{"file string", "Path to a YAML or JSON evidence manifest"}},
		flags:     append([]helpRow{{"--open", "Open the report after rendering"}}, reportFlags...),
	},
	{
		name: "browse", description: "Browse reports or list them as JSON",
		usage: []string{"browse [flags]"},
		flags: []helpRow{{"--json", "List reports as JSON"}},
	},
	{
		name: "view", description: "Open a report with access to original evidence",
		usage:     []string{"view <index.html>"},
		arguments: []helpRow{{"index.html string", "Path to the report's HTML entry point"}},
	},
	{
		name: "hub", description: "Rebuild and open the HTML report index",
		usage: []string{"hub [flags]"},
		flags: []helpRow{noOpenFlag},
	},
	{
		name: "verify", description: "Run a command and capture its result",
		usage: []string{`verify --cmd "<command>" [flags]`},
		flags: append([]helpRow{
			{"--cmd string", "Shell command to run (required)"},
			{"--name string", "Label for the check (defaults to the command)"},
			{"--out string", "Save the result to a checks JSON file"},
			{"--append", "Append the result to the checks file specified by --out"},
		}, reportFlags...),
	},
	{
		name: "diff", description: "Report Git changes",
		usage: []string{"diff [flags]"},
		flags: append([]helpRow{
			{"--base string", "Revision to compare against (default HEAD)"},
			{"--layout <unified|split>", "Set the diff layout"},
			{"--untracked", "Include patches for untracked files"},
		}, reportFlags...),
	},
	{
		name: "tree", description: "Report the directory structure",
		usage:     []string{"tree [flags] [<directory>]"},
		arguments: []helpRow{{"directory string", "Directory to report on (defaults to the current directory)"}},
		flags:     append([]helpRow{{"--depth integer", "Maximum tree depth (1–10, default 3)"}}, reportFlags...),
	},
	{name: "worktrees", description: "Report Git worktree status", usage: []string{"worktrees [flags]"}, flags: reportFlags},
	{name: "image", description: "Compare two images", usage: []string{"image [flags] <before> <after>"}, arguments: compareArgs, flags: reportFlags},
	{name: "video", description: "Compare two videos", usage: []string{"video [flags] <before> <after>"}, arguments: compareArgs, flags: reportFlags},
	{name: "audio", description: "Compare two audio files", usage: []string{"audio [flags] <before> <after>"}, arguments: compareArgs, flags: reportFlags},
	{
		name: "skill", description: "Read or install the bundled agent skill",
		usage: []string{
			"skill show [references/evidence.md|references/reading/sample.html|references/reading/theme.css]",
			"skill install <claude|codex|opencode|cursor|gemini|copilot> [--project]",
			"install-skill [--project] [--dir <path>]",
		},
		flags: []helpRow{
			{"--project", "Install the skill in the current project"},
			{"--dir string", "Set the destination directory for install-skill"},
		},
	},
	{name: "schema", description: "Print the report manifest JSON Schema", usage: []string{"schema"}},
	{name: "update", description: "Install the latest stable GitHub release", usage: []string{"update"}},
	{name: "version", description: "Print the installed version", usage: []string{"version", "--version"}},
	{name: "help", description: "Show help for a command or report section", usage: []string{"help [<command|section-type>]", "<command> --help"}},
}

func showTopic(topic string) error {
	if !strings.ContainsAny(topic, "/\\") {
		err := printFile("internal/manifest/sections/" + topic + ".txt")
		if !errors.Is(err, os.ErrNotExist) {
			return err
		}
	}
	return showHelp(topic)
}

func showHelp(topic string) error {
	var output strings.Builder
	switch topic {
	case "":
		fmt.Fprint(&output, "DESCRIPTION\n  Build HTML reports with evidence\n\nUSAGE\n  showme <subcommand> [flags]\n")
		writeHelpRows(&output, "GLOBAL FLAGS", []helpRow{helpFlag, {"--version", "Show version information"}})
		commands := make([]helpRow, 0, len(helpCommands))
		for _, command := range helpCommands {
			commands = append(commands, helpRow{command.name, command.description})
		}
		writeHelpRows(&output, "SUBCOMMANDS", commands)
		_, err := fmt.Print(output.String())
		return err
	case "--version":
		topic = "version"
	case "install-skill":
		topic = "skill"
	}
	for _, command := range helpCommands {
		if command.name != topic {
			continue
		}
		fmt.Fprintf(&output, "DESCRIPTION\n  %s\n\nUSAGE\n", command.description)
		for _, usage := range command.usage {
			fmt.Fprintln(&output, "  showme "+usage)
		}
		writeHelpRows(&output, "ARGUMENTS", command.arguments)
		writeHelpRows(&output, "FLAGS", command.flags)
		writeHelpRows(&output, "GLOBAL FLAGS", []helpRow{helpFlag})
		_, err := fmt.Print(output.String())
		return err
	}
	return fmt.Errorf("no help for %q. Run showme --help", topic)
}

func writeHelpRows(output *strings.Builder, heading string, rows []helpRow) {
	if len(rows) == 0 {
		return
	}
	fmt.Fprintln(output, "\n"+heading)
	columns := tabwriter.NewWriter(output, 0, 0, 4, ' ', 0)
	for _, row := range rows {
		fmt.Fprintf(columns, "  %s\t%s\n", row.label, row.description)
	}
	columns.Flush()
}
