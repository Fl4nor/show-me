package main

import (
	"errors"
	"os"
	"path/filepath"
)

func locked(path string, action func() error) error {
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		return err
	}
	file, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return err
	}
	defer file.Close()
	if err := lockFile(file); err != nil {
		return err
	}
	return action()
}

func replaceFile(path string, data []byte) error {
	file, err := os.CreateTemp(filepath.Dir(path), ".showme-write-")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	if _, err := file.Write(data); err != nil {
		file.Close()
		return err
	}
	if err := file.Close(); err != nil {
		return err
	}
	return os.Rename(file.Name(), path)
}

func writeCheck(path string, item map[string]any, appendMode bool) error {
	return locked(path+".lock", func() error {
		var checks []any
		if appendMode {
			old, err := os.ReadFile(path)
			switch {
			case err == nil:
				checks, err = parseChecks(old)
				if err != nil {
					return err
				}
			case !errors.Is(err, os.ErrNotExist):
				return err
			}
		}
		data, err := marshal(object{"version": 1, "checks": append(checks, item)})
		if err != nil {
			return err
		}
		return replaceFile(path, data)
	})
}
