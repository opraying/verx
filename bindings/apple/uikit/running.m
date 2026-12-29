// Starting an app whose window scenes are looked after by a class made at run time.
#import <TargetConditionals.h>
#if !TARGET_OS_OSX && !TARGET_OS_WATCH
#import <UIKit/UIKit.h>
#import <crt_externs.h>

static Class sceneClass;

@interface BloodAppDelegate : UIResponder <UIApplicationDelegate>
@end

@implementation BloodAppDelegate
- (UISceneConfiguration *)application:(UIApplication *)app
    configurationForConnectingSceneSession:(UISceneSession *)session
                                   options:(UISceneConnectionOptions *)options {
  UISceneConfiguration *c = [[[UISceneConfiguration alloc] initWithName:nil sessionRole:session.role] autorelease];
  if ([session.role isEqualToString:UIWindowSceneSessionRoleApplication]) c.delegateClass = sceneClass;
  return c;
}
@end

int32_t blood_uikit_run_scenes(Class scene) {
  sceneClass = scene;
  return UIApplicationMain(*_NSGetArgc(), *_NSGetArgv(), nil, @"BloodAppDelegate");
}

int32_t blood_uikit_run(Class delegate) {
  return UIApplicationMain(*_NSGetArgc(), *_NSGetArgv(), nil, NSStringFromClass(delegate));
}
#endif
