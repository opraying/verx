// Finds the Windows App Runtime, which has WinUI, for a program that is no package. What it takes is in Windows 11, or beside the
// program, and is therefore asked for by name.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <appmodel.h>
#include <stdint.h>
#include <wchar.h>

int32_t blood_winrt_is_packaged(void) {
    UINT32 length = 0;
    return GetCurrentPackageFullName(&length, NULL) == ERROR_INSUFFICIENT_BUFFER;
}

static HMODULE beside(const wchar_t *name) {
    wchar_t path[1024];
    DWORD n = GetModuleFileNameW(NULL, path, 1024);
    if (!n || n >= 1024) return NULL;
    while (n && path[n - 1] != L'\\') n--;
    if (n + wcslen(name) >= 1024) return NULL;
    wcscpy(path + n, name);
    return LoadLibraryExW(path, NULL, LOAD_WITH_ALTERED_SEARCH_PATH);
}

// 1 if the runtime itself is beside the program, 0 if not, or what is wrong with it.
int32_t blood_winrt_runtime_beside(void) {
    HMODULE it = beside(L"Microsoft.WindowsAppRuntime.dll");
    if (!it) return 0;
    HRESULT (WINAPI *load)(void) = (void *)GetProcAddress(it, "WindowsAppRuntime_EnsureIsLoaded");
    if (!load) return HRESULT_FROM_WIN32(ERROR_PROC_NOT_FOUND);
    HRESULT code = load();
    return code < 0 ? code : 1;
}

// The same for the library beside the program that finds an installed one, which also works on Windows 10.
int32_t blood_winrt_runtime_by_bootstrap(uint32_t major, uint32_t minor, int32_t asks) {
    HMODULE it = beside(L"Microsoft.WindowsAppRuntime.Bootstrap.dll");
    if (!it) return 0;
    HRESULT (WINAPI *start)(UINT32, PCWSTR, PACKAGE_VERSION, UINT32) = (void *)GetProcAddress(it, "MddBootstrapInitialize2");
    if (!start) return HRESULT_FROM_WIN32(ERROR_PROC_NOT_FOUND);
    // 8 shows a window that says where to get it.
    HRESULT code = start(major << 16 | minor, L"", (PACKAGE_VERSION){0}, asks ? 8 : 0);
    return code < 0 ? code : 1;
}

// Adds an installed package to those that the process finds classes in, for as long as it runs.
int32_t blood_winrt_use_package(const uint16_t *family, uint16_t least) {
    HMODULE base = GetModuleHandleW(L"kernelbase.dll");
    HRESULT (WINAPI *create)(PSID, PCWSTR, PACKAGE_VERSION, int32_t, int32_t, PCWSTR, int32_t, PWSTR *) = (void *)GetProcAddress(base, "TryCreatePackageDependency");
    HRESULT (WINAPI *add)(PCWSTR, INT32, int32_t, void **, PWSTR *) = (void *)GetProcAddress(base, "AddPackageDependency");
    if (!create || !add) return E_NOTIMPL;
    PACKAGE_VERSION version = {0};
    version.Major = least;
    PWSTR id = NULL, name = NULL;
    void *context = NULL;
    // The processor of the program, for as long as the process.
    HRESULT code = create(NULL, (PCWSTR)family, version, 0, 0, NULL, 0, &id);
    if (code >= 0) code = add(id, 0, 0, &context, &name);
    if (id) HeapFree(GetProcessHeap(), 0, id);
    if (name) HeapFree(GetProcessHeap(), 0, name);
    return code < 0 ? code : 0;
}
