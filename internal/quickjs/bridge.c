#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#ifdef _WIN32
#include <windows.h>
#else
#include <time.h>
#endif

#include "bridge.h"
#include "quickjs/quickjs.h"

struct ShowmeJS {
    JSRuntime *runtime;
    JSContext *context;
    uint64_t deadline;
};

static uint64_t milliseconds(void) {
#ifdef _WIN32
    return GetTickCount64();
#else
    struct timespec now;
    clock_gettime(CLOCK_MONOTONIC, &now);
    return (uint64_t)now.tv_sec * 1000 + now.tv_nsec / 1000000;
#endif
}

static int interrupted(JSRuntime *runtime, void *opaque) {
    (void)runtime;
    return milliseconds() >= ((ShowmeJS *)opaque)->deadline;
}

static char *copy_text(const char *text, size_t length) {
    char *copy = malloc(length + 1);
    if (copy) {
        memcpy(copy, text, length);
        copy[length] = '\0';
    }
    return copy;
}

static void exception(JSContext *ctx, char **error) {
    JSValue value = JS_GetException(ctx);
    const char *text = JS_ToCString(ctx, value);
    if (text) {
        *error = copy_text(text, strlen(text));
        JS_FreeCString(ctx, text);
    }
    JS_FreeValue(ctx, value);
}

ShowmeJS *showme_js_new(const char *source, size_t length, char **error) {
    ShowmeJS *js = calloc(1, sizeof(*js));
    if (!js) return NULL;
    js->runtime = JS_NewRuntime();
    if (!js->runtime) {
        free(js);
        return NULL;
    }
    JS_SetMemoryLimit(js->runtime, 128 * 1024 * 1024);
    JS_SetMaxStackSize(js->runtime, 512 * 1024);
    JS_SetInterruptHandler(js->runtime, interrupted, js);
    js->deadline = milliseconds() + 10000;
    js->context = JS_NewContext(js->runtime);
    if (!js->context) {
        showme_js_free(js);
        return NULL;
    }
    JSValue result = JS_ReadObject(js->context, (const uint8_t *)source, length, JS_READ_OBJ_BYTECODE);
    if (!JS_IsException(result)) result = JS_EvalFunction(js->context, result);
    if (JS_IsException(result)) {
        exception(js->context, error);
        showme_js_free(js);
        return NULL;
    }
    JS_FreeValue(js->context, result);
    return js;
}

char *showme_js_call(ShowmeJS *js, const char *input,
                    size_t length, size_t *out_length, char **error) {
    JS_UpdateStackTop(js->runtime);
    JSContext *ctx = js->context;
    JSValue global = JS_GetGlobalObject(ctx);
    JSValue function = JS_GetPropertyStr(ctx, global, "render");
    JSValue argument = JS_NewStringLen(ctx, input, length);
    JSValue result = JS_IsException(argument) ? JS_EXCEPTION
        : JS_Call(ctx, function, JS_UNDEFINED, 1, &argument);
    char *copy = NULL;
    if (JS_IsException(result)) {
        exception(ctx, error);
    } else {
        const char *text = JS_ToCStringLen(ctx, out_length, result);
        if (text) {
            copy = copy_text(text, *out_length);
            JS_FreeCString(ctx, text);
        } else {
            exception(ctx, error);
        }
    }
    JS_FreeValue(ctx, argument);
    JS_FreeValue(ctx, result);
    JS_FreeValue(ctx, function);
    JS_FreeValue(ctx, global);
    return copy;
}

void showme_js_free(ShowmeJS *js) {
    if (js->context) JS_FreeContext(js->context);
    JS_FreeRuntime(js->runtime);
    free(js);
}
