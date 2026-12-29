// Templates, and signals that a `.ui` text names. The declarations are the stable ABI of GTK 4, as in glib/runtime.c.
#include <stdint.h>
#include <string.h>

typedef struct { size_t type; const char *name; uint32_t class_size, size; } Sizes;
typedef struct { void *init, *finalize, *data; } InterfaceInfo;

extern void *g_malloc0(size_t);
extern void g_free(void *);
extern void *g_object_new_with_properties(size_t, uint32_t, const char **, const void *);
extern void g_object_unref(void *);
extern void g_object_set_data_full(void *, const char *, void *, void *);
extern void *g_object_get_data(void *, const char *);
extern void g_object_watch_closure(void *, void *);
extern size_t g_type_register_static_simple(size_t, const char *, uint32_t, void *, uint32_t, void *, uint32_t);
extern void g_type_add_interface_static(size_t, size_t, const InterfaceInfo *);
extern void g_type_query(size_t, Sizes *);
extern void *g_bytes_new(const void *, size_t);
extern void g_bytes_unref(void *);
extern void g_set_error(void **, uint32_t, int, const char *, ...);
extern uint32_t gtk_builder_error_quark(void);
extern size_t gtk_builder_scope_get_type(void);
extern size_t gtk_builder_cscope_get_type(void);
extern void *gtk_builder_get_current_object(void *);
extern void gtk_widget_class_set_template(void *, void *);
extern void gtk_widget_class_set_template_from_resource(void *, const char *);
extern void gtk_widget_class_set_template_scope(void *, void *);
extern void *gtk_widget_get_template_child(void *, size_t, const char *);
extern void *blood_glib_closure(uint64_t, void *);
extern void blood_gobject_subclass_has_template(void *);

// A scope says what the names in a `.ui` text mean. This one knows types as GTK's own does, and signals by the tokens it
// was given.
static void *create_closure(void *scope, void *builder, const char *name, uint32_t flags, void *object, void **error) {
    (void)flags;
    uint64_t *token = g_object_get_data(scope, name);
    if (!token) {
        // Invalid function is number 13 of GtkBuilderError.
        g_set_error(error, gtk_builder_error_quark(), 13, "no token was given for the signal handler \`%s\`", name);
        return NULL;
    }
    // In a template that is the widget it belongs to.
    if (!object) object = gtk_builder_get_current_object(builder);
    void *closure = blood_glib_closure(*token, object);
    if (object) g_object_watch_closure(object, closure);
    return closure;
}

// ABI: offsetof(GtkBuilderScopeInterface, create_closure) == 32
static void fill(void **interface, void *unused) { (void)unused; interface[4] = (void *)create_closure; }

void *blood_gtk_scope_new(void) {
    static size_t type;
    if (!type) {
        Sizes sizes = {0};
        g_type_query(gtk_builder_cscope_get_type(), &sizes);
        type = g_type_register_static_simple(gtk_builder_cscope_get_type(), "BloodBuilderScope", sizes.class_size, NULL, sizes.size, NULL, 0);
        InterfaceInfo info = {(void *)fill, NULL, NULL};
        g_type_add_interface_static(type, gtk_builder_scope_get_type(), &info);
    }
    return g_object_new_with_properties(type, 0, NULL, NULL);
}
void blood_gtk_scope_add(void *scope, const char *name, uint64_t token) {
    uint64_t *kept = g_malloc0(sizeof token);
    *kept = token;
    g_object_set_data_full(scope, name, kept, g_free);
}

void blood_gtk_set_template(void *class, const char *ui, uint64_t size, const char *resource, void *scope) {
    if (!class) return;
    if (resource) {
        gtk_widget_class_set_template_from_resource(class, resource);
    } else {
        void *bytes = g_bytes_new(ui, size);
        gtk_widget_class_set_template(class, bytes);
        g_bytes_unref(bytes);
    }
    gtk_widget_class_set_template_scope(class, scope);
    blood_gobject_subclass_has_template(class);
}

void *blood_gtk_part(void *widget, const char *name) { return gtk_widget_get_template_child(widget, **(size_t **)widget, name); }
