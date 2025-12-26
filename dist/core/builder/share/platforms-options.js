"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.overwriteCommonOptions = exports.PLATFORMS = exports.NATIVE_PLATFORM = exports.MINIGAME_PLATFORM = void 0;
exports.NATIVE_PLATFORM = [
    'android',
    'ios',
    'windows',
    'mac',
];
exports.MINIGAME_PLATFORM = [
    'wechatgame',
];
// 支持的平台数组，顺序将会影响界面的平台排序
exports.PLATFORMS = [
    ...exports.NATIVE_PLATFORM,
    'web-desktop',
    'web-mobile',
    ...exports.MINIGAME_PLATFORM,
];
exports.overwriteCommonOptions = [
    'buildPath',
    'server',
    'sourceMaps',
    'server',
    'polyfills',
    'name',
    'mainBundleIsRemote',
    'experimentalEraseModules',
    'buildStageGroup',
];
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicGxhdGZvcm1zLW9wdGlvbnMuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi8uLi9zcmMvY29yZS9idWlsZGVyL3NoYXJlL3BsYXRmb3Jtcy1vcHRpb25zLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7OztBQUdhLFFBQUEsZUFBZSxHQUFlO0lBQ3ZDLFNBQVM7SUFDVCxLQUFLO0lBQ0wsU0FBUztJQUNULEtBQUs7Q0FDUixDQUFDO0FBRUYsd0JBQXdCO0FBQ1gsUUFBQSxTQUFTLEdBQWE7SUFDL0IsR0FBRyx1QkFBZTtJQUVsQixhQUFhO0lBQ2IsWUFBWTtDQUNmLENBQUM7QUFFVyxRQUFBLHNCQUFzQixHQUE0QjtJQUMzRCxXQUFXO0lBQ1gsUUFBUTtJQUNSLFlBQVk7SUFDWixRQUFRO0lBQ1IsV0FBVztJQUNYLE1BQU07SUFDTixvQkFBb0I7SUFDcEIsMEJBQTBCO0lBQzFCLGlCQUFpQjtDQUNwQixDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgUGxhdGZvcm0gfSBmcm9tICcuLi9AdHlwZXMnO1xuaW1wb3J0IHsgT3ZlcndyaXRlQ29tbW9uT3B0aW9uIH0gZnJvbSAnLi4vQHR5cGVzL3Byb3RlY3RlZCc7XG5cbmV4cG9ydCBjb25zdCBOQVRJVkVfUExBVEZPUk06IFBsYXRmb3JtW10gPSBbXG4gICAgJ2FuZHJvaWQnLFxuICAgICdpb3MnLFxuICAgICd3aW5kb3dzJyxcbiAgICAnbWFjJyxcbl07XG5cbi8vIOaUr+aMgeeahOW5s+WPsOaVsOe7hO+8jOmhuuW6j+WwhuS8muW9seWTjeeVjOmdoueahOW5s+WPsOaOkuW6j1xuZXhwb3J0IGNvbnN0IFBMQVRGT1JNUzogc3RyaW5nW10gPSBbXG4gICAgLi4uTkFUSVZFX1BMQVRGT1JNLFxuXG4gICAgJ3dlYi1kZXNrdG9wJyxcbiAgICAnd2ViLW1vYmlsZScsXG5dO1xuXG5leHBvcnQgY29uc3Qgb3ZlcndyaXRlQ29tbW9uT3B0aW9uczogT3ZlcndyaXRlQ29tbW9uT3B0aW9uW10gPSBbXG4gICAgJ2J1aWxkUGF0aCcsXG4gICAgJ3NlcnZlcicsXG4gICAgJ3NvdXJjZU1hcHMnLFxuICAgICdzZXJ2ZXInLFxuICAgICdwb2x5ZmlsbHMnLFxuICAgICduYW1lJyxcbiAgICAnbWFpbkJ1bmRsZUlzUmVtb3RlJyxcbiAgICAnZXhwZXJpbWVudGFsRXJhc2VNb2R1bGVzJyxcbiAgICAnYnVpbGRTdGFnZUdyb3VwJyxcbl07XG4iXX0=