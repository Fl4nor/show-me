package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"unicode"

	"charm.land/bubbles/v2/list"
	"charm.land/bubbles/v2/viewport"
	tea "charm.land/bubbletea/v2"
	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"
	"github.com/charmbracelet/x/term"
)

type reportListItem struct {
	title, detail, summary, search, path string
}

func (r reportListItem) Title() string       { return r.title }
func (r reportListItem) Description() string { return r.detail }
func (r reportListItem) FilterValue() string { return r.search }

func terminalText(s string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsControl(r) && r != '\n' {
			return ' '
		}
		return r
	}, ansi.Strip(s))
}

func browseReports(root string, asJSON bool) error {
	entries, err := loadReportEntries(root)
	if err != nil {
		return err
	}
	if asJSON {
		type reportSummary struct {
			Title     string `json:"title"`
			Summary   string `json:"summary"`
			CreatedAt string `json:"createdAt"`
			Branch    string `json:"branch"`
			Verdict   string `json:"verdict"`
			Path      string `json:"path"`
		}
		reports := make([]reportSummary, 0, len(entries))
		for _, entry := range entries {
			reports = append(reports, reportSummary{
				Title: entry.Title, Summary: entry.Summary, CreatedAt: entry.CreatedAt,
				Branch: entry.Branch, Verdict: entry.Stats.Verdict, Path: entry.path,
			})
		}
		return json.NewEncoder(os.Stdout).Encode(reports)
	}
	if len(entries) == 0 {
		_, err := fmt.Fprintln(os.Stdout, "No reports yet. Run showme render <report.yaml> to create one.")
		return err
	}
	if !term.IsTerminal(os.Stdin.Fd()) || !term.IsTerminal(os.Stdout.Fd()) {
		return errors.New("showme browse requires an interactive terminal. Use showme browse --json for report data")
	}
	_, err = tea.NewProgram(newReportBrowser(entries)).Run()
	return err
}

type reportBrowser struct {
	reports list.Model
	preview viewport.Model
	shown   string
	status  string
	width   int
	height  int
}

type reportOpened struct{ err error }

func newReportBrowser(entries []hubEntry) reportBrowser {
	items := make([]list.Item, 0, len(entries))
	for _, entry := range entries {
		date, _, _ := strings.Cut(entry.CreatedAt, "T")
		detail := strings.Join(nonempty(date, entry.Branch, entry.Stats.Verdict), " · ")
		items = append(items, reportListItem{
			title:   strings.Join(strings.Fields(terminalText(entry.Title)), " "),
			detail:  strings.Join(strings.Fields(terminalText(detail)), " "),
			summary: strings.TrimSpace(terminalText(entry.Summary)),
			search:  terminalText(entry.Search),
			path:    entry.path,
		})
	}
	delegate := list.NewDefaultDelegate()
	delegate.SetSpacing(0)
	reports := list.New(items, delegate, 0, 0)
	reports.Title = "Show Me Reports"
	reports.SetStatusBarItemName("report", "reports")
	reports.SetShowHelp(false)
	reports.DisableQuitKeybindings()
	preview := viewport.New()
	preview.SoftWrap = true
	return reportBrowser{reports: reports, preview: preview}
}

func (m reportBrowser) Init() tea.Cmd { return nil }

func (m reportBrowser) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	switch msg := msg.(type) {
	case tea.WindowSizeMsg:
		m.width, m.height = msg.Width, msg.Height
		m.preview.SetWidth(max(1, msg.Width-4))
		m.preview.SetHeight(max(1, msg.Height/3-2))
		m.reports.SetSize(msg.Width, max(1, msg.Height-m.preview.Height()-4))
	case reportOpened:
		m.status = "Opened report"
		if msg.err != nil {
			m.status = "Could not open report: " + terminalText(msg.err.Error())
		}
	case tea.KeyPressMsg:
		if msg.Keystroke() == "ctrl+c" {
			return m, tea.Quit
		}
		if !m.reports.SettingFilter() {
			switch msg.Keystroke() {
			case "q":
				return m, tea.Quit
			case "pgup":
				m.preview.PageUp()
				return m, nil
			case "pgdown":
				m.preview.PageDown()
				return m, nil
			case "enter":
				if item, ok := m.reports.SelectedItem().(reportListItem); ok {
					m.status = "Opening report…"
					return m, func() tea.Msg { return reportOpened{openTarget(item.path)} }
				}
			}
		}
	}
	var cmd tea.Cmd
	m.reports, cmd = m.reports.Update(msg)
	item, _ := m.reports.SelectedItem().(reportListItem)
	if item.path != m.shown && m.width > 0 {
		summary := item.summary
		switch {
		case item.path == "":
			summary = "No matching reports."
		case summary == "":
			summary = "This report has no summary."
		}
		m.preview.SetContent(summary)
		m.preview.GotoTop()
		m.shown = item.path
	}
	return m, cmd
}

func (m reportBrowser) View() tea.View {
	view := tea.NewView("")
	view.AltScreen = true
	if m.width == 0 {
		return view
	}
	if m.width < 24 || m.height < 12 {
		view.SetContent(ansi.Truncate("Resize terminal · Ctrl+C quit", m.width, "…"))
		return view
	}
	help := "↑/↓ select  / filter  Esc clear  PgUp/PgDn preview  Enter open  q quit"
	if m.reports.SettingFilter() {
		help = "Enter apply filter   Esc cancel"
	}
	heading := strings.Join(nonempty("Summary", m.status), " · ")
	heading = lipgloss.NewStyle().Bold(true).Render(ansi.Truncate(heading, m.preview.Width(), "…"))
	panel := lipgloss.NewStyle().Border(lipgloss.RoundedBorder()).Padding(0, 1).
		Render(heading + "\n" + m.preview.View())
	view.SetContent(lipgloss.JoinVertical(lipgloss.Left, m.reports.View(), panel,
		ansi.Truncate(help, m.width, "…")))
	return view
}
