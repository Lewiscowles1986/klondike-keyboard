# Remap a controller

This maps a controller button to a game action. It works for any pad the browser reports, including one with no shipped layout.

## 1. Connect the pad and reveal it

Plug in the controller and press any button. Browsers only reveal a controller after it has been used, so nothing appears until then.

## 2. Open the Controllers screen

Open **Controllers** from the tabs, or the controller button on the play toolbar. The pad test panel appears.

![The pad test panel, showing the generic grid](../assets/screenshots/controllers.png)

## 3. Pick the drawing

Choose the drawing that matches your pad. If your pad is not listed, choose **Generic**: it shows the raw button indices, which is what you need when nothing else fits.

## 4. Teach a control

Click the control on the drawing, then press the button it should be. The drawing lights for that input from then on. Press `Esc` to cancel.

Use this when a light lands on the wrong control. It changes only what lights, never what a button does ([D24](../explanation/decisions.md)).

## 5. Bind an action

Find the action under **Mapping** and press **Bind**, then press the button or push the stick. Press `Esc` to cancel. Bindings are saved for this pad and survive a reload.

Six bindings play the whole game; see [the input model](../explanation/input-model.md) for what **Act** does.

## 6. Share or restore a layout

Press **Show mapping** to print the layout as JSON. Copy it to share it, or paste one in and press **Load mapping** to restore it exactly. The [gamepad reference](../reference/gamepad.md) lists the shipped layouts if you want a starting point.

## If the pad is not recognised

An adapter can report one id for several controllers. When that happens, the panel asks which controller is attached; choose one and it is remembered for that pad.

If the id matches no profile, the pad is left unbound, and you can bind it by hand. That is deliberate: a wrong layout is worse than none.
