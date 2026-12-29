// Starting a program that lies in the package of an app: an extension, which the system starts and ends.
#import <Foundation/Foundation.h>
#import <crt_externs.h>

// In Foundation, but in no header: the linker of Xcode names it as the entry of every extension.
extern int NSExtensionMain(int argc, char *argv[]);

int32_t blood_foundation_run_extension(void) { return NSExtensionMain(*_NSGetArgc(), *_NSGetArgv()); }
