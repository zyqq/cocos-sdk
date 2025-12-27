"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.projectManager = void 0;
/**
 * 项目管理器，提供打开项目、创建项目的入口
 */
class ProjectManager {
    _currentLauncher = null;
    /**
     * 查询所有项目模板，用于创建的命令行选项显示
     * @returns
     */
    queryTemplates() {
        // TODO
    }
    /**
     * 创建一个项目
     * @param projectPath
     * @param type
     * @returns
     */
    async create(projectPath, type = '3d', template) {
        const { Project } = await Promise.resolve().then(() => __importStar(require('./project/script')));
        // TODO 支持模板后，Project 模块，无需支持空项目的创建了，都由管理器拷贝模板
        return await Project.create(projectPath, type);
    }
    /**
     * 打开某个项目
     * @param path
     */
    async open(path) {
        // 如果已有项目打开，先关闭
        if (this._currentLauncher) {
            await this.close();
        }
        const { default: Launcher } = await Promise.resolve().then(() => __importStar(require('./launcher')));
        const projectLauncher = new Launcher(path);
        await projectLauncher.startup();
        this._currentLauncher = projectLauncher;
    }
    async close() {
        if (!this._currentLauncher) {
            console.warn('No project is open, skip close');
            return;
        }
        await this._currentLauncher.close();
        this._currentLauncher = null;
    }
}
exports.projectManager = new ProjectManager();
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicHJvamVjdC1tYW5hZ2VyLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vc3JjL2NvcmUvcHJvamVjdC1tYW5hZ2VyLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQUdBOztHQUVHO0FBQ0gsTUFBTSxjQUFjO0lBRVIsZ0JBQWdCLEdBQW9CLElBQUksQ0FBQztJQUVqRDs7O09BR0c7SUFDSCxjQUFjO1FBQ1YsT0FBTztJQUNYLENBQUM7SUFFRDs7Ozs7T0FLRztJQUNILEtBQUssQ0FBQyxNQUFNLENBQUMsV0FBbUIsRUFBRSxPQUFvQixJQUFJLEVBQUUsUUFBaUI7UUFDekUsTUFBTSxFQUFFLE9BQU8sRUFBRSxHQUFHLHdEQUFhLGtCQUFrQixHQUFDLENBQUM7UUFDckQsOENBQThDO1FBQzlDLE9BQU8sTUFBTSxPQUFPLENBQUMsTUFBTSxDQUFDLFdBQVcsRUFBRSxJQUFJLENBQUMsQ0FBQztJQUNuRCxDQUFDO0lBRUQ7OztPQUdHO0lBQ0gsS0FBSyxDQUFDLElBQUksQ0FBQyxJQUFZO1FBQ25CLE1BQU0sRUFBRSxPQUFPLEVBQUUsUUFBUSxFQUFFLEdBQUcsd0RBQWEsWUFBWSxHQUFDLENBQUM7UUFDekQsTUFBTSxlQUFlLEdBQUcsSUFBSSxRQUFRLENBQUMsSUFBSSxDQUFDLENBQUM7UUFDM0MsTUFBTSxlQUFlLENBQUMsT0FBTyxFQUFFLENBQUM7SUFDcEMsQ0FBQztJQUVELEtBQUssQ0FBQyxLQUFLO1FBQ1AsSUFBSSxDQUFDLElBQUksQ0FBQyxnQkFBZ0IsRUFBRSxDQUFDO1lBQ3pCLE1BQU0sSUFBSSxLQUFLLENBQUMsb0JBQW9CLENBQUMsQ0FBQztRQUMxQyxDQUFDO1FBQ0QsTUFBTSxJQUFJLENBQUMsZ0JBQWdCLENBQUMsS0FBSyxFQUFFLENBQUM7UUFDcEMsSUFBSSxDQUFDLGdCQUFnQixHQUFHLElBQUksQ0FBQztJQUNqQyxDQUFDO0NBQ0o7QUFFWSxRQUFBLGNBQWMsR0FBRyxJQUFJLGNBQWMsRUFBRSxDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHR5cGUgTGF1bmNoZXIgZnJvbSAnLi9sYXVuY2hlcic7XG5pbXBvcnQgeyBQcm9qZWN0VHlwZSB9IGZyb20gJy4vcHJvamVjdC9AdHlwZXMvcHVibGljJztcblxuLyoqXG4gKiDpobnnm67nrqHnkIblmajvvIzmj5DkvpvmiZPlvIDpobnnm67jgIHliJvlu7rpobnnm67nmoTlhaXlj6NcbiAqL1xuY2xhc3MgUHJvamVjdE1hbmFnZXIge1xuXG4gICAgcHJpdmF0ZSBfY3VycmVudExhdW5jaGVyOiBMYXVuY2hlciB8IG51bGwgPSBudWxsO1xuXG4gICAgLyoqXG4gICAgICog5p+l6K+i5omA5pyJ6aG555uu5qih5p2/77yM55So5LqO5Yib5bu655qE5ZG95Luk6KGM6YCJ6aG55pi+56S6XG4gICAgICogQHJldHVybnMgXG4gICAgICovXG4gICAgcXVlcnlUZW1wbGF0ZXMoKSB7XG4gICAgICAgIC8vIFRPRE9cbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDliJvlu7rkuIDkuKrpobnnm65cbiAgICAgKiBAcGFyYW0gcHJvamVjdFBhdGggXG4gICAgICogQHBhcmFtIHR5cGUgXG4gICAgICogQHJldHVybnMgXG4gICAgICovXG4gICAgYXN5bmMgY3JlYXRlKHByb2plY3RQYXRoOiBzdHJpbmcsIHR5cGU6IFByb2plY3RUeXBlID0gJzNkJywgdGVtcGxhdGU/OiBzdHJpbmcpIHtcbiAgICAgICAgY29uc3QgeyBQcm9qZWN0IH0gPSBhd2FpdCBpbXBvcnQoJy4vcHJvamVjdC9zY3JpcHQnKTtcbiAgICAgICAgLy8gVE9ETyDmlK/mjIHmqKHmnb/lkI7vvIxQcm9qZWN0IOaooeWdl++8jOaXoOmcgOaUr+aMgeepuumhueebrueahOWIm+W7uuS6hu+8jOmDveeUseeuoeeQhuWZqOaLt+i0neaooeadv1xuICAgICAgICByZXR1cm4gYXdhaXQgUHJvamVjdC5jcmVhdGUocHJvamVjdFBhdGgsIHR5cGUpO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIOaJk+W8gOafkOS4qumhueebrlxuICAgICAqIEBwYXJhbSBwYXRoXG4gICAgICovXG4gICAgYXN5bmMgb3BlbihwYXRoOiBzdHJpbmcpIHtcbiAgICAgICAgY29uc3QgeyBkZWZhdWx0OiBMYXVuY2hlciB9ID0gYXdhaXQgaW1wb3J0KCcuL2xhdW5jaGVyJyk7XG4gICAgICAgIGNvbnN0IHByb2plY3RMYXVuY2hlciA9IG5ldyBMYXVuY2hlcihwYXRoKTtcbiAgICAgICAgYXdhaXQgcHJvamVjdExhdW5jaGVyLnN0YXJ0dXAoKTtcbiAgICB9XG5cbiAgICBhc3luYyBjbG9zZSgpIHtcbiAgICAgICAgaWYgKCF0aGlzLl9jdXJyZW50TGF1bmNoZXIpIHtcbiAgICAgICAgICAgIHRocm93IG5ldyBFcnJvcignTm8gcHJvamVjdCBpcyBvcGVuJyk7XG4gICAgICAgIH1cbiAgICAgICAgYXdhaXQgdGhpcy5fY3VycmVudExhdW5jaGVyLmNsb3NlKCk7XG4gICAgICAgIHRoaXMuX2N1cnJlbnRMYXVuY2hlciA9IG51bGw7XG4gICAgfVxufVxuXG5leHBvcnQgY29uc3QgcHJvamVjdE1hbmFnZXIgPSBuZXcgUHJvamVjdE1hbmFnZXIoKTtcbiJdfQ==