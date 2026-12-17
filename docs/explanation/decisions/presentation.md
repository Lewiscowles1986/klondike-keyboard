# Decisions: Presentation

Screens, state placement, and how the board is drawn. Part of the [decision log](../decisions.md), where each decision has one number.

<a id="d17"></a>

## D17 The game lives above the screens

The deal and the pad hook are held by the app, not by a screen. Leaving the table to remap a controller must not deal a fresh hand.

<a id="d18"></a>

## D18 Only the play screen claims keys

A menu is full of things that `1` or `N` should not do. The keyboard listener and focus are enabled only while playing, which also stops the board stealing focus from a settings field.

<a id="d19"></a>

## D19 The pad is observed, not played, on the controllers screen

The hook runs in observe mode there, so a bound button cannot move a card behind the panel. Testing belongs on its own screen for the same reason.

<a id="d20"></a>

## D20 Screens are a hash switch, not a router

There is one page, no server, and it must reload offline. The location hash is the one navigation state a static host serves without a rewrite rule, and it makes the back gesture and deep links work.

<a id="d21"></a>

## D21 Selection is announced as data

Selection, focus and card identity are `data-` attributes rather than a particular border colour. Tests and consumers state the fact, so the visual treatment can change without them caring.

<a id="d22"></a>

## D22 Cards are drawn from type and CSS

Seven columns must fit a 320px screen, which is about 40px a card. A full pip arrangement is unreadable at that size, so the rank is drawn in the corners and a large glyph in the centre. There are no sprite sheets, so nothing is fetched and the board stays sharp at any size.

<a id="d23"></a>

## D23 A pad drawing is hand-written JSX, one per pad

A drawing is layout, and layout generated from a coordinate table ends up subtly wrong. Each pad owns its own view; the only shared contract is the input map from a raw input to a control name.

<a id="d24"></a>

## D24 A drawing is a hypothesis the player can correct

Adapters number their buttons differently, and a wrong drawing looks broken. Clicking a drawn control and pressing the button teaches that mapping, stored per pad and per drawing. It changes only what lights, never what a button does.

<a id="d29"></a>

## D29 Motion follows the user's preference

Transitions are only feedback, so somebody who asks their system for reduced motion should not get them: the game stays playable and stills. The screenshot suite asks for the same preference, so a documentation image cannot race an animation.
