import type { ClientRemote } from '@deepseek-ai/dsh-api-remotes/client';
export interface CatalogProvider {
    provider: string;
    displayName: string;
    active: boolean;
    declared?: boolean;
}
export interface CatalogEffort {
    id: string;
    name: string;
    description?: string;
}
export interface CatalogModel {
    id: string;
    name: string;
    description?: string;
    reasoning?: {
        efforts: CatalogEffort[];
        defaultEffort?: string;
    };
}
export interface CatalogGroup {
    id: string;
    name: string;
    models: CatalogModel[];
}
export interface CatalogFailure {
    id: string;
    name: string;
    message: string;
}
export interface LocalCatalog {
    providers: CatalogProvider[];
    groups: CatalogGroup[];
    failures: CatalogFailure[];
}
export declare function loadLocalCatalog(remote: ClientRemote): Promise<LocalCatalog>;
export declare function groupFor(catalog: LocalCatalog | undefined, provider: string): CatalogGroup | undefined;
export declare function modelFor(catalog: LocalCatalog | undefined, provider: string, model: string): CatalogModel | undefined;
//# sourceMappingURL=catalog.d.ts.map