# ASCII-art guide for the demo banner

Build the ASCII-art words for the banner "I ❤️‍🔥 DIBS" (all capitals) from the glyphs below. Do not draw letters freehand: copy the glyphs exactly.

## Glyphs

Every glyph is 5 rows tall. Each row of a glyph has the same width, padded with spaces; the widths are listed so you can check your copy.

`I` (width 5):

```text
#####
  #  
  #  
  #  
#####
```

`D` (width 5):

```text
#### 
#   #
#   #
#   #
#### 
```

`B` (width 5):

```text
#### 
#   #
#### 
#   #
#### 
```

`S` (width 5):

```text
 ####
#    
 ### 
    #
#### 
```

## Putting them together

`art.txt` holds two blocks: the word `I`, then the word `DIBS`. The page shows the real ❤️‍🔥 emoji between them, so there is no ASCII heart.

1. Block 1 is the 5 rows of `I`, copied as they are.
2. Then one empty line.
3. Block 2 is `DIBS`, built one row at a time for rows 1 to 5: that row of `D`, `I`, `B` and `S`, with 2 spaces between each. The `I` in DIBS is the same glyph as block 1.
4. Trailing spaces at the end of a row may be dropped; spaces inside a row may not.

## Check before you save

- `art.txt` has 11 lines: 5 rows, 1 empty line, 5 rows.
- In block 2, every row is 26 characters wide before trimming: 5 + 2 + 5 + 2 + 5 + 2 + 5.
- Block 2 must read exactly like this, row for row (the bottom row of its `I` is a full `#####`, like the top):

```text
####   #####  ####    ####
#   #    #    #   #  #
#   #    #    ####    ###
#   #    #    #   #      #
####   #####  ####   ####
```

- Use only `#` and spaces. No tabs, no other characters.
- After saving, run `awk 'NR>6 { printf "%d ", length } END { print "" }' art.txt`. With trailing spaces dropped it must print `26 22 25 26 25`. If any number differs, or any row differs from the block above, rebuild that row from the glyphs and check again.

Write the two blocks to `art.txt`, and nothing else.
