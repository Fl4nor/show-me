//go:build linux || darwin

package main

import (
	"fmt"
	"os"
	"os/exec"
	"runtime"
	"syscall"
	"time"
)

func lockFile(file *os.File) error {
	for {
		err := syscall.Flock(int(file.Fd()), syscall.LOCK_EX)
		if err != syscall.EINTR {
			return err
		}
	}
}

func shellCommand(command string) *exec.Cmd {
	return exec.Command("sh", "-c", command)
}

func replaceRunningExecutable(staged, path string) error {
	return os.Rename(staged, path)
}

func openTarget(target string) error {
	command := "open"
	if runtime.GOOS == "linux" {
		if os.Getenv("DISPLAY") == "" && os.Getenv("WAYLAND_DISPLAY") == "" {
			return fmt.Errorf("no graphical session detected")
		}
		command = "xdg-open"
	}
	process := exec.Command(command, target)
	if err := process.Start(); err != nil {
		return fmt.Errorf("%s: %w", command, err)
	}
	done := make(chan error, 1)
	go func() { done <- process.Wait() }()
	select {
	case err := <-done:
		if err != nil {
			return fmt.Errorf("%s: %w", command, err)
		}
	case <-time.After(500 * time.Millisecond):
	}
	return nil
}
