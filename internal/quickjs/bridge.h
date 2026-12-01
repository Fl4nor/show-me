#include <stddef.h>

typedef struct ShowmeJS ShowmeJS;
ShowmeJS *showme_js_new(const char *source, size_t length, char **error);
char *showme_js_call(ShowmeJS *js, const char *input,
                     size_t length, size_t *out_length, char **error);
void showme_js_free(ShowmeJS *js);
