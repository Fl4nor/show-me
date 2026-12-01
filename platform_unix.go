//go:build linux || darwin

package main

import (
	"os"
	"os/exec"
	"syscall"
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
