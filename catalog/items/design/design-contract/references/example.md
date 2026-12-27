# Example

Read when: you want to see a filled contract section. The product and values are invented.

```markdown
# Design contract: Lantern Desk
## Tokens
Source: the theme file. ink #1A1A1A on paper #FFFFFF, 17.40:1. accent-text #C2185B on paper, 5.87:1.
## Hard rules
R-1 Colours come from tokens. Check: a search for "#" followed by hex digits in the component folder returns nothing. Why: themes break on literals.
R-2 One icon library. Check: the dependency list has one. Why: stroke weights clash.
R-3 One primary action per view. Check: judgement, not machine checked. Why: two accents compete.
## Pending
[decision pending: dark theme] default: light only.
```
