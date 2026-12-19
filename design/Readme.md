# Dit

One purchase at a time.

## Walk through the design

Open **Dit-Design.pdf** for the 12-page book. Select a row on the contents page to jump to a screen. On the rules page, the small dot and dash return to the contents. Select the title to open the code view or the status line to switch between paper and night.

Open **Dit-Preview.html** in a modern browser to try the offline prototype. It includes the artwork and fonts. The bottom menu lists every screen. Left and right arrows turn the page. Press D to change the theme on the cover or desktop screens, C to toggle the code view, and F for focus. Escape leaves focus mode.

- **Rules**. Hover over R800 to see the type and currency. Select a money, category or time value for a short list of alternatives. Switch to the code view and follow the same colour across the page.
- **Editing**. This close-up is a separate draft. Choose a category or select the invalid duration to correct it.
- **Watch**. On Ready, tap the display for a dot or hold it for at least 350 ms for a dash. Enter the next signal within 1.3 seconds. A pause completes the code. You can also choose an example to play it.
- **Armed**. Use once simulates a purchase and closes the window. Lock now cancels it. Try again resets the watch.

| Rule | Input | Default effect |
| --- | --- | --- |
| Groceries | ·– | One grocery purchase under R800 within 10 minutes |
| Coffee | ·· | One restaurant purchase under R60 within 5 minutes |
| Panic | ––– | Decline every purchase |
| Any other input | | Keep the card locked |

The prototype uses fictional details and illustrative code. It runs locally and has no connection to a bank, watch or server. Reloading resets the examples. The desktop status and complication show a fixed moment in the example.

## Using the artwork

- **Brand** contains the wordmark, one-colour alternatives, app icon, symbol, illustrated alphabet and fictional card. The name after “on” indicates the intended background. Keep clear space of at least one dot diameter around the mark.
- **Desktop** contains the rules, editing close-up and split view in both themes. The artboards are 1600 × 1000. The PNG exports are 3200 × 2000.
- **Watch** contains four round 450 × 450 displays, the 120 × 120 complication, a sample watch face and a sequence strip. Corners are transparent.
- **Cover** contains both 3840 × 2160 images, scalable 16:9 vectors and a six-second, silent 1920 × 1080 loop at 30 fps.
- **System** contains the reference sheet, CSS properties and JSON values for type, colour, spacing and Morse. Channel is the rose accent for online and in-person transactions.
- **Editable** mirrors the artwork with live SVG text. Install the included Fraunces and DM Mono fonts before editing. The SVGs outside this folder have outlined text and can be placed without installing fonts.
- **Fonts** includes the original typefaces and their SIL Open Font Licences.

## Reading the mark

The dot above the i continues into a dash above the t. Together they form ·–, the letter A and the Groceries shortcut. The longer sequence –··  ··  – spells Dit. In the watch tree, each branch carries the signal needed to reach the next letter.
