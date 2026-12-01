package quickjs

// #cgo CFLAGS: -D_GNU_SOURCE -Os
// #cgo !windows LDFLAGS: -lm
// #include <stdlib.h>
// #include "bridge.h"
import "C"

import (
	_ "embed"
	"errors"
	"unsafe"
)

//go:generate bash ../../scripts/generate-renderer.sh
//go:embed mermaid.qbc
var mermaid []byte

//go:embed diff.qbc
var diff []byte

type Engine struct {
	js *C.ShowmeJS
}

func New(diagrams bool) (*Engine, error) {
	graphics := diff
	if diagrams {
		graphics = mermaid
	}
	var message *C.char
	source := C.CBytes(graphics)
	defer C.free(unsafe.Pointer(source))
	js := C.showme_js_new((*C.char)(source), C.size_t(len(graphics)), &message)
	if js == nil {
		return nil, engineError(message)
	}
	return &Engine{js: js}, nil
}

func (e *Engine) Close() {
	C.showme_js_free(e.js)
}

func (e *Engine) Render(source string) (string, error) {
	input := C.CString(source)
	defer C.free(unsafe.Pointer(input))
	var length C.size_t
	var message *C.char
	result := C.showme_js_call(e.js, input, C.size_t(len(source)), &length, &message)
	if result == nil {
		return "", engineError(message)
	}
	defer C.free(unsafe.Pointer(result))
	return C.GoStringN(result, C.int(length)), nil
}

func engineError(message *C.char) error {
	if message == nil {
		return errors.New("QuickJS could not allocate renderer memory")
	}
	defer C.free(unsafe.Pointer(message))
	return errors.New(C.GoString(message))
}
