"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const path_1 = require("path");
const configuration_1 = require("../configuration");
const project_1 = __importDefault(require("../project"));
const engine_1 = require("../engine");
class AssetConfig {
    /**
     * 环境共享的资源库配置
     */
    _assetConfig = {
        restoreAssetDBFromCache: false,
        flagReimportCheck: false,
        assetDBList: [],
        root: '',
        libraryRoot: '',
        tempRoot: '',
        createTemplateRoot: '',
        sortingPlugin: [],
        // fbx.material.smart
    };
    _init = false;
    /**
     * 持有的可双向绑定的配置管理实例
     */
    _configInstance;
    get data() {
        if (!this._init) {
            throw new Error('AssetConfig not init');
        }
        return this._assetConfig;
    }
    async init() {
        if (this._init) {
            console.warn('AssetConfig already init');
            return;
        }
        this._configInstance = await configuration_1.configurationRegistry.register('import', {
            restoreAssetDBFromCache: this._assetConfig.restoreAssetDBFromCache,
            globList: this._assetConfig.globList,
            createTemplateRoot: (0, path_1.join)(this._assetConfig.root, '.creator/templates'),
        });
        if (!project_1.default.path) {
            throw new Error('Project not found');
        }
        this._assetConfig.root = project_1.default.path;
        const enginePath = engine_1.Engine.getInfo().typescript.path;
        this._assetConfig.libraryRoot = this._assetConfig.libraryRoot || (0, path_1.join)(this._assetConfig.root, 'library');
        this._assetConfig.tempRoot = (0, path_1.join)(this._assetConfig.root, 'temp/asset-db');
        this._assetConfig.assetDBList = [{
                name: 'assets',
                target: (0, path_1.join)(this._assetConfig.root, 'assets'),
                readonly: false,
                visible: true,
                library: (0, path_1.join)(this._assetConfig.root, 'library'),
            }, {
                name: 'internal',
                target: (0, path_1.join)(enginePath, 'editor/assets'),
                readonly: false,
                visible: true,
                library: (0, path_1.join)(enginePath, 'editor/library'),
            }];
        this._init = true;
    }
    getProject(path, scope) {
        return this._configInstance.get(path, scope);
    }
    setProject(path, value, scope) {
        return this._configInstance.set(path, value, scope);
    }
    /**
     * 重置配置状态，用于项目切换
     */
    reset() {
        this._init = false;
        this._assetConfig = {
            restoreAssetDBFromCache: false,
            flagReimportCheck: false,
            assetDBList: [],
            root: '',
            libraryRoot: '',
            tempRoot: '',
            createTemplateRoot: '',
            sortingPlugin: [],
        };
        this._configInstance = undefined;
    }
}
exports.default = new AssetConfig();
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYXNzZXQtY29uZmlnLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vc3JjL2NvcmUvYXNzZXRzL2Fzc2V0LWNvbmZpZy50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7OztBQUFBLCtCQUE0QjtBQUU1QixvREFBaUc7QUFDakcseURBQWlDO0FBQ2pDLHNDQUFtQztBQWdDbkMsTUFBTSxXQUFXO0lBQ2I7O09BRUc7SUFDSyxZQUFZLEdBQWtCO1FBQ2xDLHVCQUF1QixFQUFFLEtBQUs7UUFDOUIsaUJBQWlCLEVBQUUsS0FBSztRQUN4QixXQUFXLEVBQUUsRUFBRTtRQUNmLElBQUksRUFBRSxFQUFFO1FBQ1IsV0FBVyxFQUFFLEVBQUU7UUFDZixRQUFRLEVBQUUsRUFBRTtRQUNaLGtCQUFrQixFQUFFLEVBQUU7UUFDdEIsYUFBYSxFQUFFLEVBQUU7UUFDakIscUJBQXFCO0tBQ3hCLENBQUM7SUFFTSxLQUFLLEdBQUcsS0FBSyxDQUFDO0lBRXRCOztPQUVHO0lBQ0ssZUFBZSxDQUFzQjtJQUM3QyxJQUFJLElBQUk7UUFDSixJQUFJLENBQUMsSUFBSSxDQUFDLEtBQUssRUFBRSxDQUFDO1lBQ2QsTUFBTSxJQUFJLEtBQUssQ0FBQyxzQkFBc0IsQ0FBQyxDQUFDO1FBQzVDLENBQUM7UUFDRCxPQUFPLElBQUksQ0FBQyxZQUFZLENBQUM7SUFDN0IsQ0FBQztJQUVELEtBQUssQ0FBQyxJQUFJO1FBQ04sSUFBSSxJQUFJLENBQUMsS0FBSyxFQUFFLENBQUM7WUFDYixPQUFPLENBQUMsSUFBSSxDQUFDLDBCQUEwQixDQUFDLENBQUM7WUFDekMsT0FBTztRQUNYLENBQUM7UUFDRCxJQUFJLENBQUMsZUFBZSxHQUFHLE1BQU0scUNBQXFCLENBQUMsUUFBUSxDQUFDLFFBQVEsRUFBRTtZQUNsRSx1QkFBdUIsRUFBRSxJQUFJLENBQUMsWUFBWSxDQUFDLHVCQUF1QjtZQUNsRSxRQUFRLEVBQUUsSUFBSSxDQUFDLFlBQVksQ0FBQyxRQUFRO1lBQ3BDLGtCQUFrQixFQUFFLElBQUEsV0FBSSxFQUFDLElBQUksQ0FBQyxZQUFZLENBQUMsSUFBSSxFQUFFLG9CQUFvQixDQUFDO1NBQ3pFLENBQUMsQ0FBQztRQUNILElBQUksQ0FBQyxpQkFBTyxDQUFDLElBQUksRUFBRSxDQUFDO1lBQ2hCLE1BQU0sSUFBSSxLQUFLLENBQUMsbUJBQW1CLENBQUMsQ0FBQztRQUN6QyxDQUFDO1FBQ0QsSUFBSSxDQUFDLFlBQVksQ0FBQyxJQUFJLEdBQUcsaUJBQU8sQ0FBQyxJQUFJLENBQUM7UUFDdEMsTUFBTSxVQUFVLEdBQUcsZUFBTSxDQUFDLE9BQU8sRUFBRSxDQUFDLFVBQVUsQ0FBQyxJQUFJLENBQUM7UUFDcEQsSUFBSSxDQUFDLFlBQVksQ0FBQyxXQUFXLEdBQUcsSUFBSSxDQUFDLFlBQVksQ0FBQyxXQUFXLElBQUksSUFBQSxXQUFJLEVBQUMsSUFBSSxDQUFDLFlBQVksQ0FBQyxJQUFJLEVBQUUsU0FBUyxDQUFDLENBQUM7UUFDekcsSUFBSSxDQUFDLFlBQVksQ0FBQyxRQUFRLEdBQUcsSUFBQSxXQUFJLEVBQUMsSUFBSSxDQUFDLFlBQVksQ0FBQyxJQUFJLEVBQUUsZUFBZSxDQUFDLENBQUM7UUFDM0UsSUFBSSxDQUFDLFlBQVksQ0FBQyxXQUFXLEdBQUcsQ0FBQztnQkFDN0IsSUFBSSxFQUFFLFFBQVE7Z0JBQ2QsTUFBTSxFQUFFLElBQUEsV0FBSSxFQUFDLElBQUksQ0FBQyxZQUFZLENBQUMsSUFBSSxFQUFFLFFBQVEsQ0FBQztnQkFDOUMsUUFBUSxFQUFFLEtBQUs7Z0JBQ2YsT0FBTyxFQUFFLElBQUk7Z0JBQ2IsT0FBTyxFQUFFLElBQUEsV0FBSSxFQUFDLElBQUksQ0FBQyxZQUFZLENBQUMsSUFBSSxFQUFFLFNBQVMsQ0FBQzthQUNuRCxFQUFFO2dCQUNDLElBQUksRUFBRSxVQUFVO2dCQUNoQixNQUFNLEVBQUUsSUFBQSxXQUFJLEVBQUMsVUFBVSxFQUFFLGVBQWUsQ0FBQztnQkFDekMsUUFBUSxFQUFFLEtBQUs7Z0JBQ2YsT0FBTyxFQUFFLElBQUk7Z0JBQ2IsT0FBTyxFQUFFLElBQUEsV0FBSSxFQUFDLFVBQVUsRUFBRSxnQkFBZ0IsQ0FBQzthQUM5QyxDQUFDLENBQUM7UUFDSCxJQUFJLENBQUMsS0FBSyxHQUFHLElBQUksQ0FBQztJQUN0QixDQUFDO0lBRUQsVUFBVSxDQUFJLElBQVksRUFBRSxLQUEwQjtRQUNsRCxPQUFPLElBQUksQ0FBQyxlQUFlLENBQUMsR0FBRyxDQUFDLElBQUksRUFBRSxLQUFLLENBQUMsQ0FBQztJQUNqRCxDQUFDO0lBRUQsVUFBVSxDQUFDLElBQVksRUFBRSxLQUFVLEVBQUUsS0FBMEI7UUFDM0QsT0FBTyxJQUFJLENBQUMsZUFBZSxDQUFDLEdBQUcsQ0FBQyxJQUFJLEVBQUUsS0FBSyxFQUFFLEtBQUssQ0FBQyxDQUFDO0lBQ3hELENBQUM7Q0FDSjtBQUVELGtCQUFlLElBQUksV0FBVyxFQUFFLENBQUMiLCJzb3VyY2VzQ29udGVudCI6WyJpbXBvcnQgeyBqb2luIH0gZnJvbSAncGF0aCc7XG5pbXBvcnQgeyBBc3NldERCUmVnaXN0ZXJJbmZvIH0gZnJvbSAnLi9AdHlwZXMvcHJpdmF0ZSc7XG5pbXBvcnQgeyBjb25maWd1cmF0aW9uUmVnaXN0cnksIENvbmZpZ3VyYXRpb25TY29wZSwgSUJhc2VDb25maWd1cmF0aW9uIH0gZnJvbSAnLi4vY29uZmlndXJhdGlvbic7XG5pbXBvcnQgcHJvamVjdCBmcm9tICcuLi9wcm9qZWN0JztcbmltcG9ydCB7IEVuZ2luZSB9IGZyb20gJy4uL2VuZ2luZSc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgQXNzZXREQkNvbmZpZyB7XG4gICAgcmVzdG9yZUFzc2V0REJGcm9tQ2FjaGU6IGJvb2xlYW47XG4gICAgZmxhZ1JlaW1wb3J0Q2hlY2s6IGJvb2xlYW47XG4gICAgZ2xvYkxpc3Q/OiBzdHJpbmdbXTtcbiAgICAvKipcbiAgICAgKiDotYTmupAgdXNlckRhdGEg55qE6buY6K6k5YC8XG4gICAgICovXG4gICAgdXNlckRhdGFUZW1wbGF0ZT86IFJlY29yZDxzdHJpbmcsIGFueT47XG5cbiAgICAvKipcbiAgICAgKiDotYTmupDmlbDmja7lupPkv6Hmga/liJfooahcbiAgICAgKi9cbiAgICBhc3NldERCTGlzdDogQXNzZXREQlJlZ2lzdGVySW5mb1tdO1xuXG4gICAgLyoqXG4gICAgICog6LWE5rqQ5qC555uu5b2V77yM6YCa5bi45piv6aG555uu55uu5b2VXG4gICAgICovXG4gICAgcm9vdDogc3RyaW5nO1xuXG4gICAgLyoqXG4gICAgICog6LWE5rqQ5bqT5a+85YWl5ZCO5qC555uu5b2V77yM6YCa5bi45qC55o2u6YWN572u55qEIHJvb3Qg6K6h566XXG4gICAgICovXG4gICAgbGlicmFyeVJvb3Q6IHN0cmluZztcblxuICAgIHRlbXBSb290OiBzdHJpbmc7XG4gICAgY3JlYXRlVGVtcGxhdGVSb290OiBzdHJpbmc7XG5cbiAgICBzb3J0aW5nUGx1Z2luOiBzdHJpbmdbXTtcbn1cblxuY2xhc3MgQXNzZXRDb25maWcge1xuICAgIC8qKlxuICAgICAqIOeOr+Wig+WFseS6q+eahOi1hOa6kOW6k+mFjee9rlxuICAgICAqL1xuICAgIHByaXZhdGUgX2Fzc2V0Q29uZmlnOiBBc3NldERCQ29uZmlnID0ge1xuICAgICAgICByZXN0b3JlQXNzZXREQkZyb21DYWNoZTogZmFsc2UsXG4gICAgICAgIGZsYWdSZWltcG9ydENoZWNrOiBmYWxzZSxcbiAgICAgICAgYXNzZXREQkxpc3Q6IFtdLFxuICAgICAgICByb290OiAnJyxcbiAgICAgICAgbGlicmFyeVJvb3Q6ICcnLFxuICAgICAgICB0ZW1wUm9vdDogJycsXG4gICAgICAgIGNyZWF0ZVRlbXBsYXRlUm9vdDogJycsXG4gICAgICAgIHNvcnRpbmdQbHVnaW46IFtdLFxuICAgICAgICAvLyBmYngubWF0ZXJpYWwuc21hcnRcbiAgICB9O1xuXG4gICAgcHJpdmF0ZSBfaW5pdCA9IGZhbHNlO1xuXG4gICAgLyoqXG4gICAgICog5oyB5pyJ55qE5Y+v5Y+M5ZCR57uR5a6a55qE6YWN572u566h55CG5a6e5L6LXG4gICAgICovXG4gICAgcHJpdmF0ZSBfY29uZmlnSW5zdGFuY2UhOiBJQmFzZUNvbmZpZ3VyYXRpb247XG4gICAgZ2V0IGRhdGEoKSB7XG4gICAgICAgIGlmICghdGhpcy5faW5pdCkge1xuICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKCdBc3NldENvbmZpZyBub3QgaW5pdCcpO1xuICAgICAgICB9XG4gICAgICAgIHJldHVybiB0aGlzLl9hc3NldENvbmZpZztcbiAgICB9XG5cbiAgICBhc3luYyBpbml0KCkge1xuICAgICAgICBpZiAodGhpcy5faW5pdCkge1xuICAgICAgICAgICAgY29uc29sZS53YXJuKCdBc3NldENvbmZpZyBhbHJlYWR5IGluaXQnKTtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuICAgICAgICB0aGlzLl9jb25maWdJbnN0YW5jZSA9IGF3YWl0IGNvbmZpZ3VyYXRpb25SZWdpc3RyeS5yZWdpc3RlcignaW1wb3J0Jywge1xuICAgICAgICAgICAgcmVzdG9yZUFzc2V0REJGcm9tQ2FjaGU6IHRoaXMuX2Fzc2V0Q29uZmlnLnJlc3RvcmVBc3NldERCRnJvbUNhY2hlLFxuICAgICAgICAgICAgZ2xvYkxpc3Q6IHRoaXMuX2Fzc2V0Q29uZmlnLmdsb2JMaXN0LFxuICAgICAgICAgICAgY3JlYXRlVGVtcGxhdGVSb290OiBqb2luKHRoaXMuX2Fzc2V0Q29uZmlnLnJvb3QsICcuY3JlYXRvci90ZW1wbGF0ZXMnKSxcbiAgICAgICAgfSk7XG4gICAgICAgIGlmICghcHJvamVjdC5wYXRoKSB7XG4gICAgICAgICAgICB0aHJvdyBuZXcgRXJyb3IoJ1Byb2plY3Qgbm90IGZvdW5kJyk7XG4gICAgICAgIH1cbiAgICAgICAgdGhpcy5fYXNzZXRDb25maWcucm9vdCA9IHByb2plY3QucGF0aDtcbiAgICAgICAgY29uc3QgZW5naW5lUGF0aCA9IEVuZ2luZS5nZXRJbmZvKCkudHlwZXNjcmlwdC5wYXRoO1xuICAgICAgICB0aGlzLl9hc3NldENvbmZpZy5saWJyYXJ5Um9vdCA9IHRoaXMuX2Fzc2V0Q29uZmlnLmxpYnJhcnlSb290IHx8IGpvaW4odGhpcy5fYXNzZXRDb25maWcucm9vdCwgJ2xpYnJhcnknKTtcbiAgICAgICAgdGhpcy5fYXNzZXRDb25maWcudGVtcFJvb3QgPSBqb2luKHRoaXMuX2Fzc2V0Q29uZmlnLnJvb3QsICd0ZW1wL2Fzc2V0LWRiJyk7XG4gICAgICAgIHRoaXMuX2Fzc2V0Q29uZmlnLmFzc2V0REJMaXN0ID0gW3tcbiAgICAgICAgICAgIG5hbWU6ICdhc3NldHMnLFxuICAgICAgICAgICAgdGFyZ2V0OiBqb2luKHRoaXMuX2Fzc2V0Q29uZmlnLnJvb3QsICdhc3NldHMnKSxcbiAgICAgICAgICAgIHJlYWRvbmx5OiBmYWxzZSxcbiAgICAgICAgICAgIHZpc2libGU6IHRydWUsXG4gICAgICAgICAgICBsaWJyYXJ5OiBqb2luKHRoaXMuX2Fzc2V0Q29uZmlnLnJvb3QsICdsaWJyYXJ5JyksXG4gICAgICAgIH0sIHtcbiAgICAgICAgICAgIG5hbWU6ICdpbnRlcm5hbCcsXG4gICAgICAgICAgICB0YXJnZXQ6IGpvaW4oZW5naW5lUGF0aCwgJ2VkaXRvci9hc3NldHMnKSxcbiAgICAgICAgICAgIHJlYWRvbmx5OiBmYWxzZSxcbiAgICAgICAgICAgIHZpc2libGU6IHRydWUsXG4gICAgICAgICAgICBsaWJyYXJ5OiBqb2luKGVuZ2luZVBhdGgsICdlZGl0b3IvbGlicmFyeScpLFxuICAgICAgICB9XTtcbiAgICAgICAgdGhpcy5faW5pdCA9IHRydWU7XG4gICAgfVxuXG4gICAgZ2V0UHJvamVjdDxUPihwYXRoOiBzdHJpbmcsIHNjb3BlPzogQ29uZmlndXJhdGlvblNjb3BlKTogUHJvbWlzZTxUPiB7XG4gICAgICAgIHJldHVybiB0aGlzLl9jb25maWdJbnN0YW5jZS5nZXQocGF0aCwgc2NvcGUpO1xuICAgIH1cblxuICAgIHNldFByb2plY3QocGF0aDogc3RyaW5nLCB2YWx1ZTogYW55LCBzY29wZT86IENvbmZpZ3VyYXRpb25TY29wZSkge1xuICAgICAgICByZXR1cm4gdGhpcy5fY29uZmlnSW5zdGFuY2Uuc2V0KHBhdGgsIHZhbHVlLCBzY29wZSk7XG4gICAgfVxufVxuXG5leHBvcnQgZGVmYXVsdCBuZXcgQXNzZXRDb25maWcoKTtcbiJdfQ==