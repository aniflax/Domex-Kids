/**
 * Options to configure module resolution.
 */
type ResolveOptions = {
  /**
   * A URL, path, or array of URLs/paths from which to resolve the module.
   * If not provided, resolution starts from the current working directory.
   * You can use `import.meta.url` to mimic the behavior of `import.meta.resolve()`.
   * For better performance, use a `file://` URL or path that ends with `/`.
   */
  from?: string | URL | (string | URL)[];
  /**
   * Resolve cache (enabled by default with a shared global object).
   * Can be set to `false` to disable or a custom `Map` to bring your own cache object.
   */
  cache?: boolean | Map<string, unknown>;
  /**
   * Additional file extensions to check.
   * For better performance, use explicit extensions and avoid this option.
   */
  extensions?: string[];
  /**
   * Conditions to apply when resolving package exports.
   * Defaults to `["node", "import"]`.
   * Conditions are applied without order.
   */
  conditions?: string[];
  /**
   * Path suffixes to check.
   * For better performance, use explicit paths and avoid this option.
   * Example: `["", "/index"]`
   */
  suffixes?: string[];
  /**
   * If set to `true` and the module cannot be resolved,
   * the resolver returns `undefined` instead of throwing an error.
   */
  try?: boolean;
  /**
   * If set to `true`, symlinks are not resolved to their real path during resolution.
   */
  preserveSymlinks?: boolean;
};
type ResolverOptions = Omit<ResolveOptions, "try">;
/**
 * Options for {@link getPackageScope}.
 */
type PackageScopeOptions = Pick<ResolveOptions, "cache">;
/**
 * The package scope of a file: its nearest `package.json`, as Node.js finds it.
 *
 * Only the fields used for module resolution are read. Scope objects are deeply frozen and
 * shared between calls.
 */
type PackageScope = {
  /**
   * Absolute path of the package directory (the one with the `package.json`).
   */
  readonly dir: string;
  /**
   * Absolute path of the `package.json` file.
   */
  readonly packageJSONPath: string;
  /**
   * The `name` field (when it is a string).
   */
  readonly name?: string;
  /**
   * The `main` field (when it is a string).
   */
  readonly main?: string;
  /**
   * The `type` field (when it is `"module"` or `"commonjs"`).
   */
  readonly type?: "module" | "commonjs";
  /**
   * The raw `exports` field.
   */
  readonly exports?: unknown;
  /**
   * The raw `imports` field.
   */
  readonly imports?: unknown;
};
type ResolveRes<Opts extends ResolveOptions> = Opts["try"] extends true ? string | undefined : string;
/**
 * Synchronously resolves a module url based on the options provided.
 *
 * @param {string} input - The identifier or path of the module to resolve.
 * @param {ResolveOptions} [options] - Options to resolve the module. See {@link ResolveOptions}.
 * @returns {string} The resolved URL as a string.
 */
export declare function resolveModuleURL<O extends ResolveOptions>(input: string | URL, options?: O): ResolveRes<O>;
/**
 * Synchronously resolves a module then converts it to a file path
 *
 * (throws error if reolved path is not file:// scheme)
 *
 * @param {string} id - The identifier or path of the module to resolve.
 * @param {ResolveOptions} [options] - Options to resolve the module. See {@link ResolveOptions}.
 * @returns {string} The resolved URL as a string.
 */
export declare function resolveModulePath<O extends ResolveOptions>(id: string | URL, options?: O): ResolveRes<O>;
export declare function createResolver(defaults?: ResolverOptions): {
  resolveModuleURL: <O extends ResolveOptions>(id: string | URL, opts: ResolveOptions) => ResolveRes<O>;
  resolveModulePath: <O extends ResolveOptions>(id: string | URL, opts: ResolveOptions) => ResolveRes<O>;
  getPackageScope: (url: string | URL, opts?: PackageScopeOptions) => PackageScope | undefined;
  clearResolveCache: () => void;
};
export declare function clearResolveCache(): void;
/**
 * Synchronously finds the package scope of a file: its nearest `package.json` by Node.js
 * rules (the lookup stops at a `node_modules` directory).
 *
 * `package.json` reads are shared with module resolution and cached in the same resolve
 * cache (see the `cache` option).
 *
 * @param {string | URL} url - A `file://` URL or absolute path. Directories need a trailing slash.
 * @param {PackageScopeOptions} [options] - Options. See {@link PackageScopeOptions}.
 * @returns {PackageScope | undefined} The package scope (frozen, shared between calls), or `undefined` if no `package.json` was found.
 */
export declare function getPackageScope(url: string | URL, options?: PackageScopeOptions): PackageScope | undefined;
export type { PackageScope, PackageScopeOptions, ResolveOptions, ResolverOptions };