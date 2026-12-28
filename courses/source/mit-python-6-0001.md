title: Computer Science in Python, adapted from MIT 6.0001
subject: Programming
level: University, first year
version: 1
summary: The first four lectures of an MIT course for students with little or no programming experience. Covers how computers follow recipes, branching and loops, searching for answers, and functions.
author: Ana Bell, Eric Grimson and John Guttag. Adapted by Navo Tech Hub.
source: 6.0001 Introduction to Computer Science and Programming in Python, Fall 2016. MIT OpenCourseWare, https://ocw.mit.edu/courses/6-0001-introduction-to-computer-science-and-programming-in-python-fall-2016/. Changes: slides from lectures 1 to 4 rewritten as short lessons, examples shortened, some quiz questions and all answer explanations added. MIT has not reviewed or endorsed this version.
licence: CC BY-NC-SA 4.0, https://creativecommons.org/licenses/by-nc-sa/4.0/. You may copy and adapt this course if you give credit, do not use it commercially, and share it under the same licence.
---
# What is computation?
A computer does two things. It performs calculations, about a billion every second, and it remembers the results. It only knows what you tell it.

## Two kinds of knowledge
- **Declarative knowledge** is a statement of fact. Example: the square root of x is a number y such that y times y equals x.
- **Imperative knowledge** is a recipe, or "how to".

The fact above does not tell you how to find a square root. This recipe does:

1. Start with a guess, g.
2. If g times g is close enough to x, stop. The answer is g.
3. Otherwise, make a new guess by averaging g and x/g.
4. Repeat with the new guess until it is close enough.

Here it is for x = 16, starting with a guess of 3:

| g | g*g | x/g | new guess |
| 3 | 9 | 5.333 | 4.167 |
| 4.167 | 17.36 | 3.84 | 4.003 |
| 4.003 | 16.03 | 3.997 | 4.000001 |

A recipe like this is an **algorithm**. It has simple steps, a flow that says when each step is done, and a way to know when to stop.

## How programs go wrong
- **Syntax** is about form. `"hi" 5` is not valid Python, just as "cat dog boy" is not an English sentence.
- **Static semantics** is about which valid forms have meaning. `3 + "hi"` has the right form, but you cannot add a number to text.
- **Semantics** is the meaning itself. A program has only one meaning, but it may not be the one you intended. It may crash, run forever, or give a wrong answer.

## Objects and types
Programs work with **objects**, and every object has a type. **Scalar** objects cannot be divided into parts:

| Type | Meaning | Example |
| int | whole numbers | 5 |
| float | real numbers | 3.27 |
| bool | truth values | True |
| NoneType | has a single value | None |

You can convert between types:

```
print(float(3))   # shows 3.0
print(int(3.9))   # shows 3
```

Notice that `int` cuts off the decimal part. It does not round.

## Expressions
An expression combines objects and operators, and has a value.

| Operator | Result |
| i + j | sum |
| i - j | difference |
| i * j | product |
| i / j | division, always a float |
| i % j | remainder when i is divided by j |
| i ** j | i to the power of j |

`**` is done first, then `*`, `/` and `%`, then `+` and `-`. Use parentheses to choose a different order.

## Binding names to values
The equal sign **binds** a name to a value. In programming you do not "solve for x".

```
pi = 3.14
radius = 2.2
area = pi * (radius ** 2)
radius = radius + 1
```

After the last line, `radius` is 3.2. But `area` has not changed, because Python does not repeat a calculation until you tell it to.

? You run this code from a file, not by typing it into the Python shell. What is printed?
```
type(5)
print(3.0 - 1)
```
- int
* 2.0
- int, then 2.0
- Nothing
> In a file, only print shows output. The type is worked out but not shown. 3.0 - 1 is a float because 3.0 is a float.

? Which of these is allowed in Python?
- x + y = 2
- x*x = 2
- 2 = x
* xy = 2
> The left side of = must be a name. Here xy is a single name, not x times y.

? What is printed?
```
usa_gold = 46
uk_gold = 27
romania_gold = 1
total_gold = usa_gold + uk_gold + romania_gold
print(total_gold)
romania_gold += 1
print(total_gold)
```
* 74, then 74
- 74, then 75
- 74
- 75
> romania_gold += 1 adds 1 to romania_gold. total_gold was already worked out and does not change by itself.

# Branching and iteration
## Strings
A **string** is text: letters, digits, spaces and special characters inside quotes. `+` joins strings and `*` repeats them.

```
hi = "hello there"
name = "ana"
print(hi + " " + name)   # shows hello there ana
print(name * 3)          # shows anaanaana
```

## Input
`input` shows a message, waits for the user to type, and gives back what was typed. The result is always a string, so convert it before using it as a number.

```
num = int(input("Type a number... "))
print(5 * num)
```

Without `int`, typing 2 would give `22222`.

## Tests
Comparisons such as `i > j`, `i == j` and `i != j` give a Boolean, `True` or `False`. You can combine Booleans:

| A | B | A and B | A or B |
| True | True | True | True |
| True | False | False | True |
| False | True | False | True |
| False | False | False | False |

## Branching
```
if x == y:
    print("x and y are equal")
    if y != 0:
        print("therefore, x / y is", x/y)
elif x < y:
    print("x is smaller")
else:
    print("y is smaller")
print("thanks!")
```

Indentation shows which lines belong together. The second `if` is inside the first one, so it is only checked when x equals y. The last line always runs.

## while loops
Imagine a game where you are lost in a forest. As long as you go right, you come back to the same place. You cannot write this with `if` alone, because you do not know how many times the player will go right.

```
n = input("You're in the Lost Forest. Go left or right? ")
while n == "right":
    n = input("You're in the Lost Forest. Go left or right? ")
print("You got out of the Lost Forest!")
```

Python checks the condition, runs the indented lines if it is true, and then checks again.

## for loops
When you know how many rounds you need, `for` is shorter:

```
for n in range(5):
    print(n)
```

The full form is `range(start, stop, step)`. It begins at `start`, moves by `step`, and ends before `stop`. If you leave them out, start is 0 and step is 1.

```
mysum = 0
for i in range(7, 10):
    mysum += i
print(mysum)   # shows 24
```

The values of `i` are 7, 8 and 9.

## break
`break` leaves the loop at once and skips the remaining lines in it. If one loop is inside another, it leaves only the inner one.

## Which loop to use
- Use `for` when you know the number of rounds.
- Use `while` when you do not.
- Every `for` loop can be rewritten as a `while` loop, but not every `while` loop can be rewritten as a `for` loop.

? What is the value of u?
```
once = "umbr"
repeat = "ella"
u = once + (repeat + " ") * 4
```
* umbrella ella ella ella
- umbrellaellaellaella
- umbrella
- umbrella4
> The part in parentheses, "ella" and a space, is repeated four times and then joined to "umbr".

? What does this code print?
```
pset_time = 15
sleep_time = 8
print(sleep_time > pset_time)
derive = True
drink = False
both = drink and derive
print(both)
```
* False, then False
- False, then True
- True, then False
- True, then True
> 8 is not greater than 15. The word and needs both sides to be true, and drink is False.

? In the branching example, what is printed before "thanks!" when x is 0 and y is 5?
- y is smaller
* x is smaller
- therefore, x / y is 0.0
> x and y are not equal, so Python skips that part and checks elif x < y, which is true.

? In the Lost Forest program, what is printed when you type "Right" with a capital R?
- The question again
* You got out of the Lost Forest!
> "Right" and "right" are different strings, so the condition is false and the loop does not run.

? What is printed?
```
mysum = 0
for i in range(5, 11, 2):
    mysum += i
    if mysum == 5:
        break
        mysum += 1
print(mysum)
```
* 5
- 6
- 21
- 24
> In the first round mysum becomes 5, so break leaves the loop at once. The line after break never runs.

# Strings, guessing and bisection
## Looking inside a string
A string is a sequence of characters. `len` gives its length. Square brackets give the character at a position, and positions start at 0.

```
s = "abc"
print(len(s))   # shows 3
print(s[0])     # shows a
print(s[-1])    # shows c
```

`s[-1]` is always the last character. `s[3]` is an error here, because the positions are only 0, 1 and 2.

## Slicing
`s[start:stop:step]` takes a piece of a string. It ends before `stop`.

```
s = "abcdefgh"
print(s[3:6])      # shows def
print(s[3:6:2])    # shows df
print(s[::-1])     # shows hgfedcba
print(s[4:1:-2])   # shows ec
```

Strings are **immutable**, which means that they cannot be changed. `s[0] = "y"` is an error. Instead, build a new string:

```
s = "hello"
s = "y" + s[1:len(s)]
print(s)   # shows yello
```

## Looping over a string
A `for` loop can go through characters directly:

```
s = "abcdefgh"
for char in s:
    if char == "i" or char == "u":
        print("There is an i or u")
```

## Guess and check
If you can guess a value and check whether it is right, you can try every value. This is also called **exhaustive enumeration**.

```
cube = 8
for guess in range(cube + 1):
    if guess ** 3 == cube:
        print("Cube root of", cube, "is", guess)   # shows Cube root of 8 is 2
```

## Good enough answers
Many numbers have no exact cube root. Then you look for an answer that is close enough. Start with a guess and add a small amount each time, until the error is less than a small number called **epsilon**.

- A smaller step makes the program slower.
- A larger epsilon makes the answer less accurate.

For the cube root of 27, with an epsilon of 0.01 and steps of 0.0001, this takes almost 30,000 guesses.

## Bisection search
There is a much faster way. Guess the middle of the range. If the guess is too low, throw away the lower half. If it is too high, throw away the upper half. Then guess the middle again.

```
cube = 27
epsilon = 0.01
num_guesses = 0
low = 0
high = cube
guess = (high + low) / 2.0
while abs(guess ** 3 - cube) >= epsilon:
    if guess ** 3 < cube:
        low = guess
    else:
        high = guess
    guess = (high + low) / 2.0
    num_guesses += 1
print(num_guesses)   # shows 14
```

It takes 14 rounds instead of almost 30,000. Each round halves the range, so the number of rounds grows like the logarithm of its size.

Bisection works when a larger input always gives a larger output, or always a smaller one.

## Challenge
This code works only for numbers of 1 or more. If x is between 0 and 1, its cube root is larger than x, so the range from 0 to x does not contain the answer. How would you change `low` and `high`? What about negative numbers?

? What does this code print?
```
s = "6.00 is 6.0001 and 6.0002"
new_str = ""
new_str += s[-1]
new_str += s[0]
new_str += s[4::30]
new_str += s[13:10:-1]
print(new_str)
```
- 260000
- 26100
* 26 100
- Nothing, it gives an error
> s[-1] is 2 and s[0] is 6. s[4::30] takes only the space at position 4. s[13:10:-1] goes backwards through positions 13, 12 and 11, giving 100.

? How many times does this code print "common letter"?
```
s1 = "mit u rock"
s2 = "i rule mit"
if len(s1) == len(s2):
    for char1 in s1:
        for char2 in s2:
            if char1 == char2:
                print("common letter")
                break
```
- 4
- 6
* 7
- 10
> Both strings have 10 characters. Of the characters in s1, m, i, t, a space, u, another space and r also appear in s2. break stops each one from being counted twice.

? Why is bisection search faster than trying every small step?
* Each guess removes half of the remaining range
- It uses a larger epsilon
- It does not check its guesses
> Halving shrinks the range very quickly, so only a few guesses are needed.

# Decomposition, abstraction and functions
Writing one long list of instructions is fine for small problems. For larger ones it becomes hard to keep track of the details. Good programmers are measured by what their code can do, not by how much of it there is.

## Two ideas from a projector
- **Abstraction**: you can use a projector without knowing how it works inside. You only need to know what goes in and what comes out. It is a "black box".
- **Decomposition**: to show a very large picture, several projectors can each show one part. Separate devices work together towards one goal.

In a program, functions give you both.

## Parts of a function
```
def is_even(i):
    """
    Input: i, a positive int
    Returns True if i is even, otherwise False
    """
    return i % 2 == 0

print(is_even(3))   # shows False
```

- The **name** is `is_even`
- The **parameter** is `i`
- The **docstring**, between triple quotes, tells other people how to use the function
- The **body** does the work
- `return` gives back the result

The body does not run when you define the function. It runs when you **call** it, as in `is_even(3)`.

## Scope
Each call creates a new space for names, called a **scope**.

```
def f(x):
    x = x + 1
    print("in f(x): x =", x)   # shows in f(x): x = 4
    return x

x = 3
z = f(x)
print(x)   # shows 3
print(z)   # shows 4
```

There are two different variables named `x`. Changing the one inside the function does not change the one outside. When the function ends, its scope disappears and only the returned value is kept.

A function can read a variable defined outside it, but assigning to that name inside creates a new local variable. For this reason the next example is an error. Python treats `x` as local, and it has no value yet.

```
def h(y):
    x += 1

x = 5
h(x)
```

## return and print
| return | print |
| Only has meaning inside a function | Can be used anywhere |
| Only one is executed in each call | Many can be executed |
| Code after it in the function does not run | Code after it still runs |
| Gives its value to the caller | Shows its value on the screen |

A function with no `return` gives back `None`, which stands for the absence of a value.

## Functions as arguments
You can pass a function to another function, like any other object.

```
def func_b(y):
    return y

def func_c(f, z):
    return f(z)

print(func_c(func_b, 2))   # shows 2
```

Decomposition and abstraction are powerful together. Code can be used many times but has to be debugged only once.

? How many lines of output appear when you run this code?
```
def add(x, y):
    return x + y

def mult(x, y):
    print(x * y)

add(1, 2)
print(add(2, 3))
mult(3, 4)
print(mult(4, 5))
```
- 0
- 2
* 4
- 5
> add(1, 2) shows nothing. Then 5 and 12 are shown. The last line shows 20 from inside mult, and then None, because mult returns nothing.

? What does this code print?
```
def sq(func, x):
    y = x ** 2
    return func(y)

def f(x):
    return x ** 2

calc = sq(f, 2)
print(calc)
```
- 4
- 8
* 16
- Nothing, it shows an error
> sq works out 2 ** 2, which is 4, and gives it to f. Then f works out 4 ** 2, which is 16.

? What is the purpose of a docstring?
- It makes the function run faster
* It tells people how to use the function without reading its body
- It returns the result
> This is abstraction: the reader needs the inputs and the result, not the details.
