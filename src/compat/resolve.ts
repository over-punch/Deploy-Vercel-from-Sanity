// Reads the installed @sanity/ui and @sanity/icons namespaces so relocated exports degrade instead of failing to link
import type { ComponentType } from 'react'
import * as sanityUi from '@sanity/ui'
import * as sanityIcons from '@sanity/icons'

/**
 * The installed namespaces, read through an index signature.
 *
 * Both packages have split their barrels: @sanity/icons v5 removed the named
 * `*Icon` exports, and @sanity/ui v4 moved Tooltip, Menu, MenuButton, MenuItem,
 * Code, Popover and useToast into subpath entry points. Those subpaths do not
 * exist on the earlier majors this plugin supports, so neither import shape works
 * across the range.
 *
 * Both packages also still *declare* the moved names in their `.d.ts` — typed
 * `never`, with a deprecation note — so a static named import type-checks at the
 * import site and only fails when the value is used or evaluated. Reading the
 * namespace turns a link-time failure into a value this code can branch on.
 *
 * Verified through Vite/Rollup: aliasing the namespace into a binding is what
 * forces bundlers to materialise a real namespace object rather than rewriting
 * member access into named bindings. Do not inline these back into direct
 * `sanityUi.x` access without re-checking the emitted bundle.
 */
export const UI = sanityUi as unknown as Record<string, unknown>
export const ICONS = sanityIcons as unknown as Record<string, unknown>

/**
 * Source shape of a runtime tombstone: a zero-argument function whose body is only
 * a `throw`. Matches both the plain and arrow forms, minified or not.
 */
const TOMBSTONE_SOURCE = /^(?:function\s*\(\s*\)|\(\s*\)\s*=>)\s*\{\s*throw\b/

/**
 * Whether an export is a runtime tombstone rather than a real component or hook.
 *
 * From @sanity/ui 4.4.16 the moved and removed names (Tooltip, Menu, MenuButton,
 * MenuItem, Code, Popover, useToast and others) are no longer absent at runtime.
 * They are exported as anonymous functions that throw "`X` moved out of
 * `@sanity/ui` in v4" when rendered or called. A plain `typeof === 'function'`
 * check reads those as present, so the plugin rendered them and the whole tool
 * crashed. Same detection as @overpunch/sanity-ui-compat 0.1.5.
 *
 * Real components and hooks are named, or take props, so the name and arity checks
 * rule them out before the source is read.
 *
 * @param value Export read off a namespace.
 */
export function isTombstone(value: unknown): boolean {
	if (typeof value !== 'function' || value.name !== '' || value.length !== 0) return false
	try {
		return TOMBSTONE_SOURCE.test(Function.prototype.toString.call(value))
	} catch {
		return false
	}
}

/**
 * Look up a component-like export, returning undefined when the installed major
 * no longer provides it.
 *
 * Accepts a function (a plain function component) or a non-null object (a
 * `forwardRef`/`memo` exotic component). A deprecation tombstone, whether a
 * non-component marker or a function that throws, is treated as absent.
 *
 * The return type is constrained to a component rather than an open generic, so a
 * caller cannot name an arbitrary shape the runtime guard does not establish.
 *
 * @param ns   Namespace to read — {@link UI} or {@link ICONS}.
 * @param name Exact export name, e.g. `Tooltip`.
 */
export function resolveComponent<P>(ns: Record<string, unknown>, name: string): ComponentType<P> | undefined {
	const value = ns[name]
	if (isTombstone(value)) return undefined
	return typeof value === 'function' || (typeof value === 'object' && value !== null)
		? (value as ComponentType<P>)
		: undefined
}

/**
 * Look up a callable export, such as a hook.
 *
 * Stricter than {@link resolveComponent}: only a function passes. An object
 * tombstone would otherwise read as present and then throw on call.
 *
 * @param ns   Namespace to read — {@link UI} or {@link ICONS}.
 * @param name Exact export name, e.g. `useToast`.
 */
export function resolveFunction<F extends (...args: never[]) => unknown>(
	ns: Record<string, unknown>,
	name: string,
): F | undefined {
	const value = ns[name]
	return typeof value === 'function' && !isTombstone(value) ? (value as F) : undefined
}

/**
 * Look up a plain object export, such as @sanity/icons' symbol map.
 *
 * @param ns   Namespace to read.
 * @param name Exact export name, e.g. `icons`.
 */
export function resolveRecord(ns: Record<string, unknown>, name: string): Record<string, unknown> | undefined {
	const value = ns[name]
	return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : undefined
}

/**
 * Whether the installed @sanity/ui expects `gap` rather than `space` on Stack.
 *
 * v4 renamed the prop, typed the old name `never`, and ignores it at runtime —
 * so guessing wrong collapses every vertical gap silently. It also rewrote Stack
 * from a `forwardRef` component into a plain function generic, in the same
 * release. Probing the shape of Stack itself keeps the signal attached to the
 * component whose prop is being chosen, rather than to an unrelated export.
 *
 * Verified: forwardRef object on @sanity/ui 2.16.27 and 3.5.3, plain function on
 * 4.0.5. Passing both prop names is not an option — `gap` leaks to the DOM as a
 * stray attribute on v2, and `space` leaks on v4.
 */
export const STACK_USES_GAP = typeof (UI.Stack as unknown) === 'function'
