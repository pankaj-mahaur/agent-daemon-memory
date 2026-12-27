---
name: liquid-glass-ios
description: "Use when adding Liquid Glass to iOS 26 views or widgets, replacing custom blur, or fixing glass that will not merge or morph, or a widget that looks wrong when tinted."
---
# Liquid Glass on iOS

Checked on 2026-12-24 against Apple developer documentation. Standard system components already use the material: do not apply it to them again. Use it for controls, bars and a few floating surfaces.

## SwiftUI (iOS 26)

- `glassEffect(_:in:)` defaults to the regular variant in a capsule. For larger surfaces pass a rounded rectangle as `in:`.
- Apply it after the modifiers that change appearance (font, frame, padding).
- `tint(_:)` marks prominence; add `interactive()` only to things that react to touch or pointer. Call both on the glass value, not on the view: `.glassEffect(.regular.tint(.blue).interactive(), in: .rect(cornerRadius: 16))`.
- Buttons: the `glass` and `glassProminent` styles.
- Put sibling glass views in one `GlassEffectContainer`; without it they render worse and cannot blend or morph.
- Container spacing is the merge distance: larger blends sooner. If it exceeds the spacing of the stack inside, shapes are already fused at rest.
- `glassEffectUnion(id:namespace:)` joins several views into one shape.
- Morphing needs all of: `glassEffectID(_:in:)` with a shared namespace, one container, and a hierarchy change inside an animation.

## UIKit (iOS 26)

- `UIGlassEffect` (tint colour, interactive flag) in a `UIVisualEffectView`. Add subviews to its `contentView`, never to the effect view.
- Several glass views: a `UIGlassContainerEffect` with a spacing, with the views in that container's content view.
- Scroll views have per-edge effects such as `topEdgeEffect`. A bar button item opts out of the shared bar background with `hidesSharedBackground`.

## WidgetKit

- On a tinted or clear Home Screen, `widgetRenderingMode` is accented: the system tints content and replaces the background.
- `widgetAccentable()` (iOS 16) puts views in the accent group; the rest stay primary.
- `widgetAccentedRenderingMode(_:)` (iOS 18) on images: keep `fullColor` for media such as cover art.
- Declare the background with `containerBackground(for: .widget)` so it can be removed.

## Traps

- Glass nested in glass, or on everything: cost and clutter.
- An opaque background behind or in front of the material defeats it.
- Older systems: guard with `if #available(iOS 26, *)` and fall back to a plain material.
- Before shipping, read the text on glass in light, dark, tinted and Reduce Transparency.
