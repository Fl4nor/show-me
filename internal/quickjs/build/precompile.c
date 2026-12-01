#include <stdio.h>
#include <stdlib.h>
#include "quickjs.h"

int main(int argc, char **argv) {
    if (argc != 3) return 1;
    FILE *input = fopen(argv[1], "rb");
    if (!input || fseek(input, 0, SEEK_END)) return 1;
    long length = ftell(input);
    if (length < 0 || fseek(input, 0, SEEK_SET)) return 1;
    char *source = calloc(1, (size_t)length + 1);
    if (!source || fread(source, 1, length, input) != (size_t)length) return 1;
    fclose(input);

    JSRuntime *runtime = JS_NewRuntime();
    if (!runtime) return 1;
    JS_SetStripInfo(runtime, JS_STRIP_DEBUG);
    JSContext *context = JS_NewContext(runtime);
    if (!context) return 1;
    JSValue script = JS_Eval(context, source, length, argv[1], JS_EVAL_FLAG_COMPILE_ONLY);
    free(source);
    if (JS_IsException(script)) {
        JSValue error = JS_GetException(context);
        const char *message = JS_ToCString(context, error);
        fprintf(stderr, "%s\n", message ? message : "QuickJS compile failed");
        return 1;
    }

    size_t size;
    uint8_t *bytecode = JS_WriteObject(context, &size, script, JS_WRITE_OBJ_BYTECODE);
    if (!bytecode) return 1;
    FILE *output = fopen(argv[2], "wb");
    if (!output || fwrite(bytecode, 1, size, output) != size || fclose(output)) return 1;
    js_free(context, bytecode);
    JS_FreeValue(context, script);
    JS_FreeContext(context);
    JS_FreeRuntime(runtime);
    return 0;
}
