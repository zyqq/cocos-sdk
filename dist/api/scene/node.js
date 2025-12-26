"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NodeApi = void 0;
const node_schema_1 = require("./node-schema");
const decorator_js_1 = require("../decorator/decorator.js");
const schema_base_1 = require("../base/schema-base");
const scene_1 = require("../../core/scene");
class NodeApi {
    /**
     * 创建节点
     */
    async createNodeByType(options) {
        const ret = {
            code: schema_base_1.COMMON_STATUS.SUCCESS,
            data: undefined,
        };
        try {
            const resultNode = await scene_1.Scene.createNodeByType(options);
            if (resultNode) {
                ret.data = resultNode;
            }
        }
        catch (e) {
            ret.code = schema_base_1.COMMON_STATUS.FAIL;
            console.error('创建节点失败:', e);
            ret.reason = e instanceof Error ? e.message : String(e);
        }
        return ret;
    }
    /**
     * 创建节点
     */
    async createNodeByAsset(options) {
        const ret = {
            code: schema_base_1.COMMON_STATUS.SUCCESS,
            data: undefined,
        };
        try {
            const resultNode = await scene_1.Scene.createNodeByAsset(options);
            if (resultNode) {
                ret.data = resultNode;
            }
        }
        catch (e) {
            ret.code = schema_base_1.COMMON_STATUS.FAIL;
            console.error('创建节点失败:', e);
            ret.reason = e instanceof Error ? e.message : String(e);
        }
        return ret;
    }
    /**
     * 删除节点
     */
    async deleteNode(options) {
        const ret = {
            code: schema_base_1.COMMON_STATUS.SUCCESS,
            data: undefined,
        };
        try {
            const result = await scene_1.Scene.deleteNode(options);
            if (!result)
                throw new Error(`node not found at path: ${options.path}`);
            ret.data = {
                path: result.path,
            };
        }
        catch (e) {
            ret.code = schema_base_1.COMMON_STATUS.FAIL;
            console.error('删除节点失败:', e);
            ret.reason = e instanceof Error ? e.message : String(e);
            delete ret.data;
        }
        return ret;
    }
    /**
     * 更新节点
     */
    async updateNode(options) {
        try {
            const data = await scene_1.Scene.updateNode(options);
            return {
                data: data,
                code: schema_base_1.COMMON_STATUS.SUCCESS,
            };
        }
        catch (e) {
            console.error('更新节点失败:', e);
            return {
                code: schema_base_1.COMMON_STATUS.FAIL,
                reason: e instanceof Error ? e.message : String(e),
            };
        }
    }
    /**
    * 查询节点
    */
    async queryNode(options) {
        const ret = {
            code: schema_base_1.COMMON_STATUS.SUCCESS,
            data: undefined,
        };
        try {
            const result = await scene_1.Scene.queryNode(options);
            if (!result)
                throw new Error(`node not found at path: ${options.path}`);
            ret.data = result;
        }
        catch (e) {
            ret.code = schema_base_1.COMMON_STATUS.FAIL;
            console.error('查询节点失败:', e);
            ret.reason = e instanceof Error ? e.message : String(e);
        }
        return ret;
    }
    /**
     * 批量创建节点
     */
    async batchCreateNodes(options) {
        const ret = {
            code: schema_base_1.COMMON_STATUS.SUCCESS,
            data: {
                created: [],
                failed: [],
            },
        };
        const { parentPath, nodes } = options;
        for (const nodeConfig of nodes) {
            try {
                const createOptions = {
                    path: parentPath,
                    name: nodeConfig.name,
                    nodeType: nodeConfig.nodeType || 'empty',
                    position: nodeConfig.position,
                };
                const resultNode = await scene_1.Scene.createNodeByType(createOptions);
                if (resultNode) {
                    // 如果有组件配置，添加组件
                    if (nodeConfig.components && nodeConfig.components.length > 0) {
                        const nodePath = parentPath === '/' ? `/${nodeConfig.name}` : `${parentPath}/${nodeConfig.name}`;
                        for (const comp of nodeConfig.components) {
                            try {
                                await scene_1.Scene.addComponent({
                                    path: nodePath,
                                    componentType: comp.type,
                                    properties: comp.props || {},
                                });
                            }
                            catch (compError) {
                                console.warn(`添加组件 ${comp.type} 失败:`, compError);
                            }
                        }
                    }
                    ret.data.created.push(resultNode);
                }
            }
            catch (e) {
                console.error(`创建节点 ${nodeConfig.name} 失败:`, e);
                ret.data.failed.push({
                    name: nodeConfig.name,
                    reason: e instanceof Error ? e.message : String(e),
                });
            }
        }
        if (ret.data.failed.length > 0 && ret.data.created.length === 0) {
            ret.code = schema_base_1.COMMON_STATUS.FAIL;
            ret.reason = '所有节点创建失败';
        }
        else if (ret.data.failed.length > 0) {
            ret.reason = `部分节点创建失败: ${ret.data.failed.map(f => f.name).join(', ')}`;
        }
        return ret;
    }
}
exports.NodeApi = NodeApi;
__decorate([
    (0, decorator_js_1.tool)('scene-create-node-by-type'),
    (0, decorator_js_1.title)('根据类型创建节点'),
    (0, decorator_js_1.description)('在当前打开的场景中的 path 路径下创建一个名字为 name，类型为 nodeType 的节点，节点的路径必须是唯一的，如果有多级节点没创建，会自动补全空节点。'),
    (0, decorator_js_1.result)(node_schema_1.SchemaNodeQueryResult),
    __param(0, (0, decorator_js_1.param)(node_schema_1.SchemaNodeCreateByType)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], NodeApi.prototype, "createNodeByType", null);
__decorate([
    (0, decorator_js_1.tool)('scene-create-node-by-asset'),
    (0, decorator_js_1.title)('根据资源创建节点'),
    (0, decorator_js_1.description)('在当前打开的场景中的 path 路径下使用 dbURL 资源，创建一个名字为 name 的节点，节点的路径必须是唯一的，如果有多级节点没创建，会自动补全空节点，资源的 dbURL 格式举例：db://assets/sample.prefab'),
    (0, decorator_js_1.result)(node_schema_1.SchemaNodeQueryResult),
    __param(0, (0, decorator_js_1.param)(node_schema_1.SchemaNodeCreateByAsset)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], NodeApi.prototype, "createNodeByAsset", null);
__decorate([
    (0, decorator_js_1.tool)('scene-delete-node'),
    (0, decorator_js_1.title)('删除节点'),
    (0, decorator_js_1.description)('在当前打开的场景中删除节点，需要传入节点的路径，比如：Canvas/Node1'),
    (0, decorator_js_1.result)(node_schema_1.SchemaNodeDeleteResult),
    __param(0, (0, decorator_js_1.param)(node_schema_1.SchemaNodeDelete)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], NodeApi.prototype, "deleteNode", null);
__decorate([
    (0, decorator_js_1.tool)('scene-update-node'),
    (0, decorator_js_1.title)('更新节点'),
    (0, decorator_js_1.description)('在当前打开的场景中更新节点，需要传入节点的路径，比如：Canvas/Node1'),
    (0, decorator_js_1.result)(node_schema_1.SchemaNodeUpdateResult),
    __param(0, (0, decorator_js_1.param)(node_schema_1.SchemaNodeUpdate)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], NodeApi.prototype, "updateNode", null);
__decorate([
    (0, decorator_js_1.tool)('scene-query-node'),
    (0, decorator_js_1.title)('查询节点'),
    (0, decorator_js_1.description)('在当前打开的场景中查询节点，需要传入节点的路径，比如：Canvas/Node1'),
    (0, decorator_js_1.result)(node_schema_1.SchemaNodeQueryResult),
    __param(0, (0, decorator_js_1.param)(node_schema_1.SchemaNodeQuery)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], NodeApi.prototype, "queryNode", null);
__decorate([
    (0, decorator_js_1.tool)('scene-batch-create-nodes'),
    (0, decorator_js_1.title)('批量创建节点'),
    (0, decorator_js_1.description)('在当前打开的场景中批量创建多个节点，减少 API 调用次数。支持一次性创建多个节点并为每个节点添加组件。'),
    (0, decorator_js_1.result)(node_schema_1.SchemaBatchCreateNodesResult),
    __param(0, (0, decorator_js_1.param)(node_schema_1.SchemaBatchCreateNodes)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], NodeApi.prototype, "batchCreateNodes", null);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibm9kZS5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uL3NyYy9hcGkvc2NlbmUvbm9kZS50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7Ozs7Ozs7Ozs7QUFBQSwrQ0FpQnVCO0FBQ3ZCLDREQUFvRjtBQUNwRixxREFBc0U7QUFDdEUsNENBQWtFO0FBRWxFLE1BQWEsT0FBTztJQUVoQjs7T0FFRztJQUtHLEFBQU4sS0FBSyxDQUFDLGdCQUFnQixDQUFnQyxPQUFpQztRQUNuRixNQUFNLEdBQUcsR0FBa0M7WUFDdkMsSUFBSSxFQUFFLDJCQUFhLENBQUMsT0FBTztZQUMzQixJQUFJLEVBQUUsU0FBUztTQUNsQixDQUFDO1FBQ0YsSUFBSSxDQUFDO1lBQ0QsTUFBTSxVQUFVLEdBQUcsTUFBTSxhQUFLLENBQUMsZ0JBQWdCLENBQUMsT0FBa0MsQ0FBQyxDQUFDO1lBQ3BGLElBQUksVUFBVSxFQUFFLENBQUM7Z0JBQ2IsR0FBRyxDQUFDLElBQUksR0FBRyxVQUFVLENBQUM7WUFDMUIsQ0FBQztRQUNMLENBQUM7UUFBQyxPQUFPLENBQUMsRUFBRSxDQUFDO1lBQ1QsR0FBRyxDQUFDLElBQUksR0FBRywyQkFBYSxDQUFDLElBQUksQ0FBQztZQUM5QixPQUFPLENBQUMsS0FBSyxDQUFDLFNBQVMsRUFBRSxDQUFDLENBQUMsQ0FBQztZQUM1QixHQUFHLENBQUMsTUFBTSxHQUFHLENBQUMsWUFBWSxLQUFLLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxPQUFPLENBQUMsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxDQUFDLENBQUMsQ0FBQztRQUM1RCxDQUFDO1FBRUQsT0FBTyxHQUFHLENBQUM7SUFDZixDQUFDO0lBR0Q7O09BRUc7SUFLRyxBQUFOLEtBQUssQ0FBQyxpQkFBaUIsQ0FBaUMsT0FBa0M7UUFDdEYsTUFBTSxHQUFHLEdBQWtDO1lBQ3ZDLElBQUksRUFBRSwyQkFBYSxDQUFDLE9BQU87WUFDM0IsSUFBSSxFQUFFLFNBQVM7U0FDbEIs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LHFCQUFNLEVBQUMsb0NBQXNCLENBQUM7SUFDYixXQUFBLElBQUEsb0JBQUssRUFBQyw4QkFBZ0IsQ0FBQyxDQUFBOzs7O3lDQW9CeEM7QUFTSztJQUpMLElBQUEsbUJBQUksRUFBQyxtQkFBbUIsQ0FBQztJQUN6QixJQUFBLG9CQUFLLEVBQUMsTUFBTSxDQUFDO0lBQ2IsSUFBQSwwQkFBVyxFQUFDLHlDQUF5QyxDQUFDO0lBQ3RELElBQUEscUJBQU0sRUFBQyxvQ0FBc0IsQ0FBQztJQUNiLFdBQUEsSUFBQSxvQkFBSyxFQUFDLDhCQUFnQixDQUFDLENBQUE7Ozs7eUNBY3hDO0FBU0s7SUFKTCxJQUFBLG1CQUFJLEVBQUMsa0JBQWtCLENBQUM7SUFDeEIsSUFBQSxvQkFBSyxFQUFDLE1BQU0sQ0FBQztJQUNiLElBQUEsMEJBQVcsRUFBQyx5Q0FBeUMsQ0FBQztJQUN0RCxJQUFBLHFCQUFNLEVBQUMsbUNBQXFCLENBQUM7SUFDYixXQUFBLElBQUEsb0JBQUssRUFBQyw2QkFBZSxDQUFDLENBQUE7Ozs7d0NBaUJ0QyIsInNvdXJjZXNDb250ZW50IjpbImltcG9ydCB7XG4gICAgU2NoZW1hTm9kZUNyZWF0ZUJ5QXNzZXQsXG4gICAgU2NoZW1hTm9kZUNyZWF0ZUJ5VHlwZSxcbiAgICBTY2hlbWFOb2RlVXBkYXRlLFxuICAgIFNjaGVtYU5vZGVEZWxldGUsXG4gICAgU2NoZW1hTm9kZVF1ZXJ5LFxuICAgIFROb2RlRGV0YWlsLFxuICAgIFROb2RlVXBkYXRlUmVzdWx0LFxuICAgIFROb2RlRGVsZXRlUmVzdWx0LFxuICAgIFRDcmVhdGVOb2RlQnlBc3NldE9wdGlvbnMsXG4gICAgVENyZWF0ZU5vZGVCeVR5cGVPcHRpb25zLFxuICAgIFRVcGRhdGVOb2RlT3B0aW9ucyxcbiAgICBUUXVlcnlOb2RlT3B0aW9ucyxcbiAgICBURGVsZXRlTm9kZU9wdGlvbnMsXG4gICAgU2NoZW1hTm9kZVF1ZXJ5UmVzdWx0LFxuICAgIFNjaGVtYU5vZGVEZWxldGVSZXN1bHQsXG4gICAgU2NoZW1hTm9kZVVwZGF0ZVJlc3VsdCxcbn0gZnJvbSAnLi9ub2RlLXNjaGVtYSc7XG5pbXBvcnQgeyBkZXNjcmlwdGlvbiwgcGFyYW0sIHJlc3VsdCwgdGl0bGUsIHRvb2wgfSBmcm9tICcuLi9kZWNvcmF0b3IvZGVjb3JhdG9yLmpzJztcbmltcG9ydCB7IENPTU1PTl9TVEFUVVMsIENvbW1vblJlc3VsdFR5cGUgfSBmcm9tICcuLi9iYXNlL3NjaGVtYS1iYXNlJztcbmltcG9ydCB7IElDcmVhdGVCeU5vZGVUeXBlUGFyYW1zLCBTY2VuZSB9IGZyb20gJy4uLy4uL2NvcmUvc2NlbmUnO1xuXG5leHBvcnQgY2xhc3MgTm9kZUFwaSB7XG5cbiAgICAvKipcbiAgICAgKiDliJvlu7roioLngrlcbiAgICAgKi9cbiAgICBAdG9vbCgnc2NlbmUtY3JlYXRlLW5vZGUtYnktdHlwZScpXG4gICAgQHRpdGxlKCfmoLnmja7nsbvlnovliJvlu7roioLngrknKVxuICAgIEBkZXNjcmlwdGlvbign5Zyo5b2T5YmN5omT5byA55qE5Zy65pmv5Lit55qEIHBhdGgg6Lev5b6E5LiL5Yib5bu65LiA5Liq5ZCN5a2X5Li6IG5hbWXvvIznsbvlnovkuLogbm9kZVR5cGUg55qE6IqC54K577yM6IqC54K555qE6Lev5b6E5b+F6aG75piv5ZSv5LiA55qE77yM5aaC5p6c5pyJ5aSa57qn6IqC54K55rKh5Yib5bu677yM5Lya6Ieq5Yqo6KGl5YWo56m66IqC54K544CCJylcbiAgICBAcmVzdWx0KFNjaGVtYU5vZGVRdWVyeVJlc3VsdClcbiAgICBhc3luYyBjcmVhdGVOb2RlQnlUeXBlKEBwYXJhbShTY2hlbWFOb2RlQ3JlYXRlQnlUeXBlKSBvcHRpb25zOiBUQ3JlYXRlTm9kZUJ5VHlwZU9wdGlvbnMpOiBQcm9taXNlPENvbW1vblJlc3VsdFR5cGU8VE5vZGVEZXRhaWw+PiB7XG4gICAgICAgIGNvbnN0IHJldDogQ29tbW9uUmVzdWx0VHlwZTxUTm9kZURldGFpbD4gPSB7XG4gICAgICAgICAgICBjb2RlOiBDT01NT05fU1RBVFVTLlNVQ0NFU1MsXG4gICAgICAgICAgICBkYXRhOiB1bmRlZmluZWQsXG4gICAgICAgIH07XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgICBjb25zdCByZXN1bHROb2RlID0gYXdhaXQgU2NlbmUuY3JlYXRlTm9kZUJ5VHlwZShvcHRpb25zIGFzIElDcmVhdGVCeU5vZGVUeXBlUGFyYW1zKTtcbiAgICAgICAgICAgIGlmIChyZXN1bHROb2RlKSB7XG4gICAgICAgICAgICAgICAgcmV0LmRhdGEgPSByZXN1bHROb2RlO1xuICAgICAgICAgICAgfVxuICAgICAgICB9IGNhdGNoIChlKSB7XG4gICAgICAgICAgICByZXQuY29kZSA9IENPTU1PTl9TVEFUVVMuRkFJTDtcbiAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoJ+WIm+W7uuiKgueCueWksei0pTonLCBlKTtcbiAgICAgICAgICAgIHJldC5yZWFzb24gPSBlIGluc3RhbmNlb2YgRXJyb3IgPyBlLm1lc3NhZ2UgOiBTdHJpbmcoZSk7XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4gcmV0O1xuICAgIH1cblxuXG4gICAgLyoqXG4gICAgICog5Yib5bu66IqC54K5XG4gICAgICovXG4gICAgQHRvb2woJ3NjZW5lLWNyZWF0ZS1ub2RlLWJ5LWFzc2V0JylcbiAgICBAdGl0bGUoJ+agueaNrui1hOa6kOWIm+W7uuiKgueCuScpXG4gICAgQGRlc2NyaXB0aW9uKCflnKjlvZPliY3miZPlvIDnmoTlnLrmma/kuK3nmoQgcGF0aCDot6/lvoTkuIvkvb/nlKggZGJVUkwg6LWE5rqQ77yM5Yib5bu65LiA5Liq5ZCN5a2X5Li6IG5hbWUg55qE6IqC54K577yM6IqC54K555qE6Lev5b6E5b+F6aG75piv5ZSv5LiA55qE77yM5aaC5p6c5pyJ5aSa57qn6IqC54K55rKh5Yib5bu677yM5Lya6Ieq5Yqo6KGl5YWo56m66IqC54K577yM6LWE5rqQ55qEIGRiVVJMIOagvOW8j+S4vuS+i++8mmRiOi8vYXNzZXRzL3NhbXBsZS5wcmVmYWInKVxuICAgIEByZXN1bHQoU2NoZW1hTm9kZVF1ZXJ5UmVzdWx0KVxuICAgIGFzeW5jIGNyZWF0ZU5vZGVCeUFzc2V0KEBwYXJhbShTY2hlbWFOb2RlQ3JlYXRlQnlBc3NldCkgb3B0aW9uczogVENyZWF0ZU5vZGVCeUFzc2V0T3B0aW9ucyk6IFByb21pc2U8Q29tbW9uUmVzdWx0VHlwZTxUTm9kZURldGFpbD4+IHtcbiAgICAgICAgY29uc3QgcmV0OiBDb21tb25SZXN1bHRUeXBlPFROb2RlRGV0YWlsPiA9IHtcbiAgICAgICAgICAgIGNvZGU6IENPTU1PTl9TVEFUVVMuU1VDQ0VTUyxcbiAgICAgICAgICAgIGRhdGE6IHVuZGVmaW5lZCxcbiAgICAgICAgfTtcbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIGNvbnN0IHJlc3VsdE5vZGUgPSBhd2FpdCBTY2VuZS5jcmVhdGVOb2RlQnlBc3NldChvcHRpb25zKTtcbiAgICAgICAgICAgIGlmIChyZXN1bHROb2RlKSB7XG4gICAgICAgICAgICAgICAgcmV0LmRhdGEgPSByZXN1bHROb2RlO1xuICAgICAgICAgICAgfVxuICAgICAgICB9IGNhdGNoIChlKSB7XG4gICAgICAgICAgICByZXQuY29kZSA9IENPTU1PTl9TVEFUVVMuRkFJTDtcbiAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoJ+WIm+W7uuiKgueCueWksei0pTonLCBlKTtcbiAgICAgICAgICAgIHJldC5yZWFzb24gPSBlIGluc3RhbmNlb2YgRXJyb3IgPyBlLm1lc3NhZ2UgOiBTdHJpbmcoZSk7XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4gcmV0O1xuICAgIH1cblxuXG4gICAgLyoqXG4gICAgICog5Yig6Zmk6IqC54K5XG4gICAgICovXG4gICAgQHRvb2woJ3NjZW5lLWRlbGV0ZS1ub2RlJylcbiAgICBAdGl0bGUoJ+WIoOmZpOiKgueCuScpXG4gICAgQGRlc2NyaXB0aW9uKCflnKjlvZPliY3miZPlvIDnmoTlnLrmma/kuK3liKDpmaToioLngrnvvIzpnIDopoHkvKDlhaXoioLngrnnmoTot6/lvoTvvIzmr5TlpoLvvJpDYW52YXMvTm9kZTEnKVxuICAgIEByZXN1bHQoU2NoZW1hTm9kZURlbGV0ZVJlc3VsdClcbiAgICBhc3luYyBkZWxldGVOb2RlKEBwYXJhbShTY2hlbWFOb2RlRGVsZXRlKSBvcHRpb25zOiBURGVsZXRlTm9kZU9wdGlvbnMpOiBQcm9taXNlPENvbW1vblJlc3VsdFR5cGU8VE5vZGVEZWxldGVSZXN1bHQ+PiB7XG4gICAgICAgIGNvbnN0IHJldDogQ29tbW9uUmVzdWx0VHlwZTxUTm9kZURlbGV0ZVJlc3VsdD4gPSB7XG4gICAgICAgICAgICBjb2RlOiBDT01NT05fU1RBVFVTLlNVQ0NFU1MsXG4gICAgICAgICAgICBkYXRhOiB1bmRlZmluZWQsXG4gICAgICAgIH07XG5cbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IFNjZW5lLmRlbGV0ZU5vZGUob3B0aW9ucyk7XG4gICAgICAgICAgICBpZiAoIXJlc3VsdCkgdGhyb3cgbmV3IEVycm9yKGBub2RlIG5vdCBmb3VuZCBhdCBwYXRoOiAke29wdGlvbnMucGF0aH1gKTtcbiAgICAgICAgICAgIHJldC5kYXRhID0ge1xuICAgICAgICAgICAgICAgIHBhdGg6IHJlc3VsdC5wYXRoLFxuICAgICAgICAgICAgfTtcbiAgICAgICAgfSBjYXRjaCAoZSkge1xuICAgICAgICAgICAgcmV0LmNvZGUgPSBDT01NT05fU1RBVFVTLkZBSUw7XG4gICAgICAgICAgICBjb25zb2xlLmVycm9yKCfliKDpmaToioLngrnlpLHotKU6JywgZSk7XG4gICAgICAgICAgICByZXQucmVhc29uID0gZSBpbnN0YW5jZW9mIEVycm9yID8gZS5tZXNzYWdlIDogU3RyaW5nKGUpO1xuICAgICAgICAgICAgZGVsZXRlIHJldC5kYXRhO1xuICAgICAgICB9XG5cbiAgICAgICAgcmV0dXJuIHJldDtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDmm7TmlrDoioLngrlcbiAgICAgKi9cbiAgICBAdG9vbCgnc2NlbmUtdXBkYXRlLW5vZGUnKVxuICAgIEB0aXRsZSgn5pu05paw6IqC54K5JylcbiAgICBAZGVzY3JpcHRpb24oJ+WcqOW9k+WJjeaJk+W8gOeahOWcuuaZr+S4reabtOaWsOiKgueCue+8jOmcgOimgeS8oOWFpeiKgueCueeahOi3r+W+hO+8jOavlOWmgu+8mkNhbnZhcy9Ob2RlMScpXG4gICAgQHJlc3VsdChTY2hlbWFOb2RlVXBkYXRlUmVzdWx0KVxuICAgIGFzeW5jIHVwZGF0ZU5vZGUoQHBhcmFtKFNjaGVtYU5vZGVVcGRhdGUpIG9wdGlvbnM6IFRVcGRhdGVOb2RlT3B0aW9ucyk6IFByb21pc2U8Q29tbW9uUmVzdWx0VHlwZTxUTm9kZVVwZGF0ZVJlc3VsdD4+IHtcbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIGNvbnN0IGRhdGEgPSBhd2FpdCBTY2VuZS51cGRhdGVOb2RlKG9wdGlvbnMpO1xuICAgICAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICAgICAgICBkYXRhOiBkYXRhLFxuICAgICAgICAgICAgICAgIGNvZGU6IENPTU1PTl9TVEFUVVMuU1VDQ0VTUyxcbiAgICAgICAgICAgIH07XG4gICAgICAgIH0gY2F0Y2ggKGUpIHtcbiAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoJ+abtOaWsOiKgueCueWksei0pTonLCBlKTtcbiAgICAgICAgICAgIHJldHVybiB7XG4gICAgICAgICAgICAgICAgY29kZTogQ09NTU9OX1NUQVRVUy5GQUlMLFxuICAgICAgICAgICAgICAgIHJlYXNvbjogZSBpbnN0YW5jZW9mIEVycm9yID8gZS5tZXNzYWdlIDogU3RyaW5nKGUpLFxuICAgICAgICAgICAgfTtcbiAgICAgICAgfVxuICAgIH1cblxuICAgIC8qKlxuICAgICog5p+l6K+i6IqC54K5XG4gICAgKi9cbiAgICBAdG9vbCgnc2NlbmUtcXVlcnktbm9kZScpXG4gICAgQHRpdGxlKCfmn6Xor6LoioLngrknKVxuICAgIEBkZXNjcmlwdGlvbign5Zyo5b2T5YmN5omT5byA55qE5Zy65pmv5Lit5p+l6K+i6IqC54K577yM6ZyA6KaB5Lyg5YWl6IqC54K555qE6Lev5b6E77yM5q+U5aaC77yaQ2FudmFzL05vZGUxJylcbiAgICBAcmVzdWx0KFNjaGVtYU5vZGVRdWVyeVJlc3VsdClcbiAgICBhc3luYyBxdWVyeU5vZGUoQHBhcmFtKFNjaGVtYU5vZGVRdWVyeSkgb3B0aW9uczogVFF1ZXJ5Tm9kZU9wdGlvbnMpOiBQcm9taXNlPENvbW1vblJlc3VsdFR5cGU8VE5vZGVEZXRhaWw+PiB7XG4gICAgICAgIGNvbnN0IHJldDogQ29tbW9uUmVzdWx0VHlwZTxUTm9kZURldGFpbD4gPSB7XG4gICAgICAgICAgICBjb2RlOiBDT01NT05fU1RBVFVTLlNVQ0NFU1MsXG4gICAgICAgICAgICBkYXRhOiB1bmRlZmluZWQsXG4gICAgICAgIH07XG5cbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IFNjZW5lLnF1ZXJ5Tm9kZShvcHRpb25zKTtcbiAgICAgICAgICAgIGlmICghcmVzdWx0KSB0aHJvdyBuZXcgRXJyb3IoYG5vZGUgbm90IGZvdW5kIGF0IHBhdGg6ICR7b3B0aW9ucy5wYXRofWApO1xuICAgICAgICAgICAgcmV0LmRhdGEgPSByZXN1bHQ7XG4gICAgICAgIH0gY2F0Y2ggKGUpIHtcbiAgICAgICAgICAgIHJldC5jb2RlID0gQ09NTU9OX1NUQVRVUy5GQUlMO1xuICAgICAgICAgICAgY29uc29sZS5lcnJvcign5p+l6K+i6IqC54K55aSx6LSlOicsIGUpO1xuICAgICAgICAgICAgcmV0LnJlYXNvbiA9IGUgaW5zdGFuY2VvZiBFcnJvciA/IGUubWVzc2FnZSA6IFN0cmluZyhlKTtcbiAgICAgICAgfVxuXG4gICAgICAgIHJldHVybiByZXQ7XG4gICAgfVxufVxuIl19