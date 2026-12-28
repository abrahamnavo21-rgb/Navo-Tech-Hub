title: Databases and SQL
subject: Databases
level: Beginner
version: 1
summary: Learn how schools, shops and clinics keep records. Design simple tables, ask questions with SQL, and join information together.
author: Navo Tech Hub
source: Original sample course
licence: Sample course, free to use and share
---
# Tables, rows and keys
A **database** is an organised collection of information that a computer can search quickly. The most common kind is the **relational database**, which keeps information in tables.

Here is a table called `students`:

| id | name | county |
| 1 | Hawa | Montserrado |
| 2 | James | Nimba |
| 3 | Fatu | Bong |

- Each **row** is one record, here one student
- Each **column** is one kind of information, such as the county

## Primary keys
Two students may have the same name. To tell them apart, each row has a value that is never repeated. This is the **primary key**. In this table it is `id`.

A good primary key never changes. A phone number is a poor choice, because people change their numbers.

## Why not a spreadsheet
A spreadsheet is fine for a short list. A database is better when:
- many people change the information at the same time
- there are many thousands of records
- rules must be kept, such as "every student must have a name"
- different kinds of information are connected to each other

? What is a primary key?
- The first row of a table
* A value that identifies one row and is never repeated
- The password of the database
> The primary key lets you tell every row apart.

? Why is a phone number a poor primary key?
* People can change their numbers
- Databases cannot store numbers
- It is too short
> A good primary key never changes.

? In the students table, what is one row?
- One county
- One kind of information
* One student
> Each row is one record. Columns are the kinds of information.

# Asking questions with SELECT
**SQL** is the language used to talk to relational databases. To ask a question, use `SELECT`.

```
SELECT name, county
FROM students;
```

This means "show the name and county of every student". Use `*` for all columns:

```
SELECT * FROM students;
```

## Choosing rows with WHERE
```
SELECT name
FROM students
WHERE county = 'Nimba';
```

With our table, this gives `James`. Text goes inside single quotes. Unlike Python, SQL compares using one equals sign.

## Putting rows in order
```
SELECT name
FROM students
ORDER BY name;
```

The result is Fatu, Hawa, James. Add `DESC` after the column name for the opposite order. Without `ORDER BY`, the database may give the rows in any order.

## Counting and grouping
```
SELECT county, COUNT(*)
FROM students
GROUP BY county;
```

`GROUP BY` puts rows with the same county together, and `COUNT(*)` counts the rows in each group. Other useful functions are `SUM`, `AVG`, `MIN` and `MAX`.

? Which part of a query chooses which rows to show?
- SELECT
- ORDER BY
* WHERE
> SELECT chooses columns. WHERE chooses rows.

? What does SELECT * mean?
* Show all columns
- Show the best rows
- Multiply the values
> The star stands for every column.

? You need the number of students in each county. What do you use?
- ORDER BY county
* GROUP BY county with COUNT(*)
- WHERE county = 'each'
> GROUP BY makes one group for each county, and COUNT(*) counts the rows in it.

# Changing information
Reading is only half of the work. You also need to add, change and remove records.

## Creating a table
```
CREATE TABLE students (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  county TEXT
);
```

`NOT NULL` is a rule: a student without a name will be refused. **NULL** means that a value is missing or unknown. It is not the same as zero or empty text.

## Adding, changing and removing
```
INSERT INTO students (id, name, county)
VALUES (4, 'Moses', 'Bong');

UPDATE students
SET county = 'Lofa'
WHERE id = 4;

DELETE FROM students
WHERE id = 4;
```

## The dangerous mistake
Look at this line:

```
DELETE FROM students;
```

There is no `WHERE`, so it removes **every** student. `UPDATE` has the same danger. A safe habit is to write a `SELECT` with the same `WHERE` first, check the rows, and only then change or delete them.

## Transactions
Sometimes two changes must happen together. When money moves from one account to another, it must leave the first and arrive in the second. A **transaction** groups changes so that either all of them happen or none of them do.

? What does DELETE FROM students; do?
- Removes the last student
- Shows an error
* Removes every row in the table
> Without WHERE, the command applies to all rows.

? What does NULL mean?
* The value is missing or unknown
- The value is zero
- The value is an empty text
> NULL is different from zero and from empty text.

? Why use a transaction to move money between accounts?
- It makes the query shorter
* Either both changes happen or neither does
- It hides the amount
> Without it, a power cut could take money from one account and never add it to the other.

# Joining tables
Suppose we also want to store grades. We could repeat the name and county of the student beside every grade. Then, if a student moved, we would have to correct many rows, and might miss some.

Instead, keep each fact in one place, and connect the tables.

`grades`:

| id | student_id | course | score |
| 1 | 1 | Networks | 82 |
| 2 | 1 | Databases | 75 |
| 3 | 2 | Networks | 68 |

The column `student_id` holds the `id` of a row in `students`. A column that points to another table is called a **foreign key**.

## JOIN
```
SELECT students.name, grades.course, grades.score
FROM students
JOIN grades ON grades.student_id = students.id;
```

| name | course | score |
| Hawa | Networks | 82 |
| Hawa | Databases | 75 |
| James | Networks | 68 |

`ON` says how the rows match. Fatu does not appear, because she has no grades and a plain `JOIN` keeps only rows that match in both tables. To keep every student, even without grades, use `LEFT JOIN`.

## Keeping each fact once
Arranging tables so that facts are not repeated is called **normalisation**. A simple test is to ask: "If this fact changes, how many rows must I correct?" The best answer is one.

## Practice
On paper, design tables for a small library. It has books, members and loans. Which columns does each table need, and which are foreign keys?

One good answer: `loans` has a `book_id` and a `member_id`, together with the date borrowed and the date returned.

? What is a foreign key?
- A key made in another country
* A column that points to a row in another table
- A second password
> In grades, student_id points to a row in students.

? Why does Fatu not appear in the JOIN result?
- Her name is too short
- She was deleted
* She has no rows in grades
> A plain JOIN keeps only rows that match in both tables.

? Why store the county of a student in only one place?
* A change needs to be made only once
- Databases cannot repeat text
- It makes names shorter
> If a fact is repeated, some copies may be missed when it changes.
