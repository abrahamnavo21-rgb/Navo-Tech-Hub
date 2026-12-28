# Navo Courses

An app for studying without internet. It opens in a browser and can be installed
on phones and computers. Courses are saved on the student's device.

## Try it
Run `npm start` in the main folder and open `http://localhost:8080/courses/`.
Opening `index.html` by double-clicking does not work: browsers only allow offline
apps on a web address (`https://` or `localhost`).

## Add or edit a course
1. Create a text file in `source/`, for example `source/biology-basics.md`. The file
   name becomes the course ID, so use small letters, numbers and hyphens, and do not
   rename it later.
2. Write the course like this:

   ````
   title: Biology Basics
   subject: Biology
   level: Beginner
   version: 1
   summary: One or two sentences about the course.
   author: Who wrote it
   source: Where it came from, with the web address
   licence: CC BY 4.0
   ---
   # First lesson title
   A paragraph with **bold** words and `code`.

   ## A heading
   - a list item

   1. a numbered step

   | Column | Column |
   | value | value |

   ? A quiz question
   - a wrong answer
   * the correct answer
   > Why it is correct

   ? A question about some code (the code is optional)
   ```
   print(2 + 3)
   ```
   * 5
   - 23
   > Numbers are added.
   ````

3. Run `npm run courses`. It checks the file and rebuilds `packs/` and `catalogue.json`.
   If something is wrong, it tells you the line.
4. When you change a course that students already have, raise its `version` by 1.
   The app then offers them an **Update** button.

**Before adding someone else's course, check its licence.** Free to read does not always
mean free to copy. Always fill in the real author, source and licence.

## The MIT course
`mit-python-6-0001.md` is adapted from MIT OpenCourseWare under
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). This means:
- **Never charge for it or place adverts with it.** If the app stops being free, remove this course.
- Keep the credit to the authors, and share changed versions under the same licence.
- Do not use MIT's name or logo to suggest that MIT supports this app.
- Some pictures in MIT's slides are excluded from the licence. None are used here.

## Good to know
- Pictures and video are not supported yet.
- Progress stays on one device. It is not sent anywhere and is not copied between devices.
- On iPhone and iPad, Safari can delete the saved data of websites that have not been used
  for a while. Installing the app (Share, then Add to Home Screen) helps to avoid this.
- If you add or remove a file that the app itself needs, update `FILES` and the
  number in `CACHE` in `sw.js`.
