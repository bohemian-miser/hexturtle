# hexturtle

A turtle on a grid of hexagons, and a small language for the paths it draws.

Open `index.html` in a browser; there is no build step. `Copy link` puts the program in the URL.

The strand crosses each hexagon from the middle of the edge it comes in by to the middle of the edge it leaves by. Point at a letter in the program to see the hexagons it draws, or at a piece's name to see what that piece draws; point at a hexagon to see its letter.

Scroll or pinch to zoom the drawing about the cursor, and drag to move it. `+`, `−` and `⤢` in the corner zoom and fit; so do the keys `+`, `-` and `0` when the drawing has focus. `◎` keeps the turtle in sight as it moves. A new program, an example or a link shows the whole drawing; editing the program leaves the view where you put it. Hexagons under 3 pixels across, or more than 6,000 in sight, are drawn as pixels rather than shapes.

## Language

The turtle sits in a hexagon with a heading. Each letter turns it, then moves it one hexagon.

| Letter | Turn |
|---|---|
| `L` | 120° left |
| `l` | 60° left |
| `S` | straight |
| `r` | 60° right |
| `R` | 120° right |

These are the five edges a path can leave a hexagon by, named relative to the edge it came in by.

- `name = …` defines a piece. A definition may run over several lines.
- `name` draws it; `name'` draws it backwards; `~name` draws its mirror image; `name*3` repeats it.
- Brackets group: `(L S R)*2`.
- The piece called `main` is drawn, or the last piece defined.
- `#` starts a comment.

A turn belongs to one hexagon, so a piece drawn backwards is its turns in reverse order with left and right swapped, and a mirrored piece is its turns with left and right swapped.

## Example

A 57-tile circuit of the Spectre hexagon tiling (rule 023468, combination 140000001) is one 19-letter word three times:

```
A = LSLRLRRLRLRLSRLRLLR
main = A*3
```

## Files

- `hexturtle.js`: the language, the walk, and which letter of the program drew each hexagon. No DOM; also loads in Node.
- `view.js`: the camera, which hexagons are in sight, and the mouse, touch and keys that move the camera. The same file as in hexmachine.
- `app.js`: the page.
- `test.js`: `node test.js`.

## Not here yet

A machine mode: states, symbols written on hexagons, and a table that reads the symbol under the turtle.
