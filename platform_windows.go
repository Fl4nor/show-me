package main

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"unsafe"
)

var lockFileEx = syscall.NewLazyDLL("kernel32.dll").NewProc("LockFileEx")
var shellExecute = syscall.NewLazyDLL("shell32.dll").NewProc("ShellExecuteW")
var ole = syscall.NewLazyDLL("ole32.dll")
var coInitializeEx = ole.NewProc("CoInitializeEx")
var coUninitialize = ole.NewProc("CoUninitialize")
var assocIsDangerous = syscall.NewLazyDLL("shlwapi.dll").NewProc("AssocIsDangerous")

func replaceRunningExecutable(staged, path string) error {
	// Windows permits renaming a running executable, but may prevent deleting it.
	previous := path + ".update-old"
	if err := os.Remove(previous); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if err := os.Rename(path, previous); err != nil {
		return err
	}
	if err := os.Rename(staged, path); err != nil {
		if restoreErr := os.Rename(previous, path); restoreErr != nil {
			return errors.Join(err, fmt.Errorf("restore previous executable from %s: %w", previous, restoreErr))
		}
		return err
	}
	return nil
}

func openTarget(target string) error {
	path, err := syscall.UTF16PtrFromString(target)
	if err != nil {
		return err
	}
	if filepath.IsAbs(target) {
		ext := filepath.Ext(strings.TrimRight(target, ". "))
		if ext != "" {
			assoc, err := syscall.UTF16PtrFromString(ext)
			if err != nil {
				return err
			}
			if dangerous, _, _ := assocIsDangerous.Call(uintptr(unsafe.Pointer(assoc))); dangerous != 0 {
				return fmt.Errorf("Windows marks %s files as unsafe to open", ext)
			}
		}
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	const apartmentThreaded = 2
	const disableOLE1DDE = 4
	status, _, _ := coInitializeEx.Call(0, apartmentThreaded|disableOLE1DDE)
	if int32(status) < 0 {
		return fmt.Errorf("CoInitializeEx failed (0x%08x)", uint32(status))
	}
	defer coUninitialize.Call()
	result, _, _ := shellExecute.Call(0, 0, uintptr(unsafe.Pointer(path)), 0, 0, 1)
	if result <= 32 {
		return fmt.Errorf("ShellExecuteW failed (%d)", result)
	}
	return nil
}

func lockFile(file *os.File) error {
	var offset syscall.Overlapped
	const exclusive = 2
	ok, _, err := lockFileEx.Call(file.Fd(), exclusive, 0, 1, 0, uintptr(unsafe.Pointer(&offset)))
	if ok == 0 {
		return err
	}
	return nil
}

func shellCommand(command string) *exec.Cmd {
	cmd := exec.Command("cmd.exe")
	cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: `cmd.exe /d /s /c "` + command + `"`}
	return cmd
}
