// The resolution helpers decide whether a Studio gets Sanity's components or the local fallbacks
import { describe, expect, it } from 'vitest'
import { isTombstone, resolveComponent, resolveFunction, resolveRecord } from '../src/compat/resolve'

/**
 * Builds a stand-in exactly as @sanity/ui 4.4.16 does for moved and removed
 * exports: an anonymous zero-argument function that throws when rendered or called.
 *
 * @param message Error the tombstone throws.
 */
function tombstone(message: string): () => never {
	return function () {
		throw Error(message)
	}
}

/** A namespace shaped like the ones @sanity/ui and @sanity/icons expose. */
const ns = {
	fn: () => 'called',
	forwardRefLike: { $$typeof: Symbol.for('react.forward_ref'), render: () => null },
	map: { rocket: 1, trash: 2 },
	// v4/v5 tombstone the removed exports; at runtime they are simply absent,
	// but a future major could leave a non-callable marker behind.
	tombstoneString: 'deprecated',
	tombstoneNumber: 0,
	tombstoneNull: null,
	tombstoneFalse: false,
	// @sanity/ui 4.4.16 onwards: moved names are callable functions that throw.
	Tooltip: tombstone('`Tooltip` moved out of `@sanity/ui` in v4. Import it from `@sanity/ui/tooltip` instead.'),
	useToast: tombstone('`useToast` moved out of `@sanity/ui` in v4. Import it from `@sanity/ui/toast` instead.'),
	// Returned from a factory, as upstream does, so it stays anonymous. Written inline
	// here it would take the property's name and no longer look like a tombstone.
	arrowTombstone: ((): (() => never) => () => { throw new Error('moved') })(),
	// Real components and hooks: named, or taking props, so never mistaken for a tombstone.
	NamedComponent: function Box() { return null },
	propsComponent: (props: unknown) => props,
} as Record<string, unknown>

describe('isTombstone', () => {
	it('recognises the throwing stand-ins @sanity/ui 4.4.16 exports', () => {
		expect(isTombstone(ns.Tooltip)).toBe(true)
		expect(isTombstone(ns.useToast)).toBe(true)
		expect(isTombstone(ns.arrowTombstone)).toBe(true)
	})

	it('leaves real components, hooks and non-functions alone', () => {
		expect(isTombstone(ns.NamedComponent)).toBe(false)
		expect(isTombstone(ns.propsComponent)).toBe(false)
		expect(isTombstone(ns.forwardRefLike)).toBe(false)
		expect(isTombstone(ns.tombstoneString)).toBe(false)
	})
})

describe('resolveComponent', () => {
	it('accepts both component shapes a barrel can expose', () => {
		// A plain function component, and a forwardRef/memo exotic object.
		expect(resolveComponent(ns, 'fn')).toBeDefined()
		expect(resolveComponent(ns, 'forwardRefLike')).toBeDefined()
	})

	it('treats an absent export as absent, which is what triggers the fallback', () => {
		expect(resolveComponent(ns, 'neverExisted')).toBeUndefined()
	})

	it('rejects non-component tombstones rather than handing them to React', () => {
		for (const key of ['tombstoneString', 'tombstoneNumber', 'tombstoneNull', 'tombstoneFalse']) {
			expect(resolveComponent(ns, key), key).toBeUndefined()
		}
	})

	it('rejects a throwing tombstone so the local fallback renders instead of crashing the tool', () => {
		expect(resolveComponent(ns, 'Tooltip')).toBeUndefined()
		expect(resolveComponent(ns, 'NamedComponent')).toBeDefined()
	})
})

describe('resolveFunction', () => {
	it('accepts a callable', () => {
		const fn = resolveFunction<() => string>(ns, 'fn')
		expect(fn?.()).toBe('called')
	})

	it('rejects a non-callable object, which would otherwise throw on call', () => {
		// A hook resolved from an object tombstone would read as present and then
		// blow up the first time a component rendered.
		expect(resolveFunction(ns, 'forwardRefLike')).toBeUndefined()
		expect(resolveFunction(ns, 'map')).toBeUndefined()
		expect(resolveFunction(ns, 'tombstoneString')).toBeUndefined()
	})

	it('rejects a throwing tombstone hook, which crashed the Deploy tool on @sanity/ui 4.4.16', () => {
		expect(resolveFunction(ns, 'useToast')).toBeUndefined()
	})
})

describe('resolveRecord', () => {
	it('returns a plain object', () => {
		expect(resolveRecord(ns, 'map')).toEqual({ rocket: 1, trash: 2 })
	})

	it('rejects anything that is not an object', () => {
		expect(resolveRecord(ns, 'fn')).toBeUndefined()
		expect(resolveRecord(ns, 'tombstoneNull')).toBeUndefined()
		expect(resolveRecord(ns, 'missing')).toBeUndefined()
	})
})
