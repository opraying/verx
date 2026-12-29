"""Writes a C program that finds out which functions of an interface are called without a look at whether they are there: the
introspection files do not tell. It makes a class with nothing in it for each interface, and calls one function by number.
Exit 77 is a jump to nowhere. `scripts/linux.py needed` runs it for all.

    needed.py DIR    with the .gir files
"""
import sys
import xml.etree.ElementTree as ET

CORE = "{http://www.gtk.org/introspection/core/1.0}"
GLIB = "{http://www.gtk.org/introspection/glib/1.0}"
C = "{http://www.gtk.org/introspection/c/1.0}"

HEAD = """#include <adwaita.h>
#include <gio/gdesktopappinfo.h>
#include <gio/gfiledescriptorbased.h>
#include <gio/gio.h>
#include <gio/gunixmounts.h>
#include <signal.h>
#include <ucontext.h>
#include <unistd.h>
static char room[4096];
static void hit(int s, siginfo_t *i, void *u) {
    ucontext_t *c = u;
#ifdef __aarch64__
    unsigned long pc = c->uc_mcontext.pc;
#else
    unsigned long pc = c->uc_mcontext.gregs[REG_RIP];
#endif
    _exit(pc == 0 ? 77 : 78);
}
static void add(GType type, GType interface) {
    static const GInterfaceInfo nothing;
    guint count;
    GType *before = g_type_interface_prerequisites(interface, &count);
    for (guint i = 0; i < count; i++) if (!g_type_is_a(type, before[i])) add(type, before[i]);
    g_type_add_interface_static(type, interface, &nothing);
}
static void *make(GType interface, GType parent) {
    GTypeQuery q;
    g_type_query(parent, &q);
    GTypeInfo info = {.class_size = q.class_size, .instance_size = q.instance_size};
    GType type = g_type_register_static(parent, "Bare", &info, 0);
    add(type, interface);
    return g_object_new(type, NULL);
}
"""
MAIN = """int main(int count, char **args) {
    unsigned i = atoi(args[1]);
    if (i >= sizeof names / sizeof *names) return 99;
    puts(names[i]);
    fflush(stdout);
    if (count > 2) return 0;
    // A stack that has run out is no jump to nowhere.
    stack_t stack = {.ss_sp = malloc(1 << 20), .ss_size = 1 << 20};
    sigaltstack(&stack, 0);
    struct sigaction s = {.sa_sigaction = hit, .sa_flags = SA_SIGINFO | SA_ONSTACK};
    gtk_init();
    sigaction(SIGSEGV, &s, 0);
    sigaction(SIGBUS, &s, 0);
    alarm(10);
    calls[i]();
    _exit(0);
}"""


def argument(p):
    t = p.find(CORE + "type")
    c = t.get(C + "type") or "void*" if t is not None else "void*"
    if p.get("direction") in ("out", "inout"):
        return "(void *)room"
    if t is not None and t.get("name") in ("utf8", "filename"):
        return '"a"'
    if c.endswith("*") or c in ("gpointer", "gconstpointer"):
        return "o"
    return "1.0" if c in ("gdouble", "gfloat", "double", "float") else "0"


def functions(folder):
    for name in ("Gio-2.0", "Gdk-4.0", "Gtk-4.0", "Adw-1"):
        space = ET.parse("%s/%s.gir" % (folder, name)).getroot().find(CORE + "namespace")
        records = {r.get("name"): r for r in space.findall(CORE + "record")}
        for k in space.findall(CORE + "interface"):
            if not k.get(GLIB + "type-struct"):
                continue
            table = records[k.get(GLIB + "type-struct")].get(C + "type")
            parent = "GTK_TYPE_WIDGET" if any("Widget" in p.get("name") for p in k.findall(CORE + "prerequisite")) else "G_TYPE_OBJECT"
            methods = {m.get("name"): m for m in k.findall(CORE + "method")}
            for v in k.findall(CORE + "virtual-method"):
                m = methods.get(v.get("invoker") or v.get("name"))
                if m is None:
                    continue
                given = [argument(p) for p in m.iterfind(CORE + "parameters/" + CORE + "parameter")] + (["0"] if m.get("throws") == "1" else [])
                yield "%s.%s" % (table, v.get("name")), k.get(GLIB + "get-type"), parent, m.get(C + "identifier"), given


print(HEAD)
all_functions = list(functions(sys.argv[1]))
for i, (_, get_type, parent, call, given) in enumerate(all_functions):
    print("static void c%d(void) { void *o = make(%s(), %s); ((long (*)())%s)(%s); }" % (i, get_type, parent, call, ", ".join(["o"] + given)))
print("static void (*const calls[])(void) = {%s};" % ", ".join("c%d" % i for i in range(len(all_functions))))
print("static const char *const names[] = {%s};" % ", ".join('"%s"' % f[0] for f in all_functions))
print(MAIN)
