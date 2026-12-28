title: Introduction to Programming with Python
subject: Programming
level: Beginner
version: 1
summary: Write your first programs. Learn values, decisions, loops and functions, with small examples you can work through on paper.
author: Navo Tech Hub
source: Original sample course
licence: Sample course, free to use and share
---
# Values and variables
A program is a list of instructions that a computer follows in order. Python is a popular first language because its instructions read almost like English.

```
name = "Hawa"
age = 19
print(name, age)
```

The first line stores the text `"Hawa"` under the name `name`. A stored value with a name is called a **variable**. The last line shows both values on the screen:

```
Hawa 19
```

## Types of value
| Type | Example | Used for |
| int | 19 | Whole numbers |
| float | 3.5 | Numbers with a decimal point |
| str | "Hawa" | Text, always inside quotes |
| bool | True | Yes or no answers |

Types matter. With numbers, `+` adds. With text, `+` joins:

```
print(2 + 3)      # shows 5
print("2" + "3")  # shows 23
```

## Changing a variable
A single `=` does not mean "is equal to". It means "store the value on the right under the name on the left". This is why the next line makes sense:

```
age = age + 1
```

Python works out `age + 1` first, then stores the answer back in `age`.

## Try it on paper
Write down what each variable holds at the end:

```
a = 4
b = a
a = 10
```

Answer: `a` is 10 and `b` is still 4. Changing `a` later does not change the number already stored in `b`.

? What does print("4" + "2") show?
- 6
* 42
- An error
> Both values are text because they are in quotes, so + joins them.

? What type of value is 3.5?
* float
- int
- str
> A number with a decimal point is a float.

? x is 5. What is x after the line x = x + 2?
- 5
- 2
* 7
> Python works out 5 + 2 first, then stores 7 in x.

# Making decisions
Programs become useful when they can choose what to do. Python uses `if` to run some lines only when a condition is true.

```
score = 72

if score >= 70:
    print("Pass")
else:
    print("Try again")
```

This shows `Pass`, because 72 is at least 70.

## Indentation
The spaces at the start of a line are part of the language. Every indented line under `if` belongs to it. Use four spaces each time. If the spacing is inconsistent, Python stops with an error.

## Comparing values
| Symbol | Meaning |
| == | is equal to |
| != | is not equal to |
| > | is greater than |
| >= | is greater than or equal to |
| < | is less than |
| <= | is less than or equal to |

Notice that comparing uses two equals signs. One equals sign stores a value.

## More than two choices
Use `elif`, short for "else if". Python checks from the top and runs only the first part that is true.

```
if score >= 90:
    print("A")
elif score >= 80:
    print("B")
elif score >= 70:
    print("C")
else:
    print("Below C")
```

## Joining conditions
- `and` needs both sides to be true
- `or` needs at least one side to be true
- `not` turns true into false, and false into true

? Which line checks whether age is equal to 18?
- if age = 18:
* if age == 18:
- if age != 18:
> Two equals signs compare. One equals sign stores a value.

? score is 85. What does the A, B, C example above show?
- A
* B
- B and then C
> 85 is not at least 90, but it is at least 80. Python stops at the first part that is true.

? When is the condition a and b true?
* Only when both a and b are true
- When either a or b is true
- When both are false
> The word and needs both sides to be true.

# Repeating with loops
Computers are good at repeating work without getting tired. A **loop** runs the same lines many times.

## The for loop
Use `for` when you want to go through a list, one item at a time.

```
prices = [5, 10, 20]
total = 0

for price in prices:
    total = total + price

print(total)
```

| Round | price | total afterwards |
| 1 | 5 | 5 |
| 2 | 10 | 15 |
| 3 | 20 | 35 |

The last line is not indented, so it runs once, after the loop ends. It shows `35`.

## Counting with range
`range(5)` gives the numbers 0, 1, 2, 3 and 4. It starts at 0 and stops before 5, so the loop runs five times.

```
for n in range(5):
    print(n)
```

## The while loop
Use `while` when you do not know in advance how many rounds you need. It keeps going as long as its condition is true.

```
balance = 100
weeks = 0

while balance > 0:
    balance = balance - 30
    weeks = weeks + 1

print(weeks)
```

The balance goes 100, 70, 40, 10, then -20. That is four rounds, so this shows `4`.

If the condition never becomes false, the loop never ends. This is called an **infinite loop**. Always check that something inside the loop moves it towards the end.

? How many times does a loop over range(3) run?
- 2
* 3
- 4
> range(3) gives 0, 1 and 2, which is three numbers.

? When is while a better choice than for?
* When you do not know how many rounds you need
- When you have a list to go through
- When you want the loop to run once
> A while loop runs for as long as its condition stays true.

? What is an infinite loop?
- A loop over a very long list
- A loop inside another loop
* A loop whose condition never becomes false
> Nothing inside the loop moves it towards the end, so it never stops.

# Writing functions
A **function** is a named set of instructions that you can use again and again. You have already used one: `print`.

```
def area(width, height):
    return width * height

room = area(4, 3)
print(room)
```

This shows `12`.

- `def` starts the definition, followed by the name of the function
- `width` and `height` are **parameters**, the values the function needs
- `return` hands an answer back to the line that called the function

## Return is not print
`print` shows something to a person. `return` gives a value back to the program, so that you can store it or use it in another calculation. A function without `return` gives back the special value `None`.

## Why use functions
1. You write the instructions once and use them in many places.
2. If there is a mistake, you correct it in one place.
3. A good name tells the reader what the code does.

## A larger example
```
def average(numbers):
    total = 0
    for n in numbers:
        total = total + n
    return total / len(numbers)

print(average([60, 70, 80]))
```

`len` gives the number of items in the list. The total is 210 and there are 3 items, so this shows `70.0`. Division with `/` always gives a float.

An empty list has a length of 0, and dividing by zero is an error. A careful programmer would check for an empty list first. Could you add that check using `if`?

? What does return do?
- Shows a value on the screen
* Gives a value back to the line that called the function
- Starts the program again
> Showing a value is the job of print.

? In def area(width, height), what are width and height called?
* Parameters
- Loops
- Conditions
> Parameters are the values a function needs to do its work.

? What does average([10, 20]) give?
- 30
- 15
* 15.0
> 30 divided by 2 is 15, and division with / always gives a float.
