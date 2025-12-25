import { TNodeDetail, TNodeUpdateResult, TNodeDeleteResult, TCreateNodeByAssetOptions, TCreateNodeByTypeOptions, TUpdateNodeOptions, TQueryNodeOptions, TDeleteNodeOptions } from './node-schema';
import { CommonResultType } from '../base/schema-base';
export declare class NodeApi {
    /**
     * 创建节点
     */
    createNodeByType(options: TCreateNodeByTypeOptions): Promise<CommonResultType<TNodeDetail>>;
    /**
     * 创建节点
     */
    createNodeByAsset(options: TCreateNodeByAssetOptions): Promise<CommonResultType<TNodeDetail>>;
    /**
     * 删除节点
     */
    deleteNode(options: TDeleteNodeOptions): Promise<CommonResultType<TNodeDeleteResult>>;
    /**
     * 更新节点
     */
    updateNode(options: TUpdateNodeOptions): Promise<CommonResultType<TNodeUpdateResult>>;
    /**
    * 查询节点
    */
    queryNode(options: TQueryNodeOptions): Promise<CommonResultType<TNodeDetail>>;
    /**
     * 批量创建节点
     */
    batchCreateNodes(options: {
        parentPath: string;
        nodes: Array<{
            name: string;
            nodeType?: string;
            position?: { x: number; y: number; z: number };
            components?: Array<{ type: string; props?: Record<string, any> }>;
        }>;
    }): Promise<CommonResultType<{
        created: TNodeDetail[];
        failed: Array<{ name: string; reason: string }>;
    }>>;
}
