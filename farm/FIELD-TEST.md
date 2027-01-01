# Field test plan for Liberia

**Status: not started.** Nothing in this file is a result.

## The question
When Navo Farm names a cassava problem on a Liberian farm, is it right often enough to trust?

Start with **cassava only**. Corn can wait: the photo check cannot name fall armyworm yet.

## How many photos
The app's rule asks for at least 150 photos. That is the minimum, not a good target. Plan for **300**:

| | Plan |
|---|---|
| Farms | 20 or more, in at least 4 counties, not all near one town |
| Photos per farm | About 15, each from a different plant |
| Sick plants | About 240: mosaic, bacterial blight, brown leaf spot and green mite, as equal as you can |
| Healthy plants | About 60 |
| From one farm | At most 5 photos of the same problem count |

Why 300: with 240 sick plants, an app that is really right 90% of the time should pass about 8 to 9 times in 10.
With 120 sick plants it could fail half the time by bad luck. An app that is right only 67% of the time
(our result in India) should practically never pass with either number. These are estimates that treat every photo as
independent, so real chances are a little worse.

If the app names 100 problems, at least 88 must be right.

A problem with fewer than 20 photos stays "not tested", even when cassava passes.

## Who decides what the plant has
This is the most important part. If the expert is wrong, the test is worthless.

- A plant disease expert (plant pathologist) decides. An extension officer's answer is saved as practice and does **not** count.
- Best: two experts decide separately, before talking. If they disagree, send a leaf to the laboratory or leave the plant out.
- Send some leaves to a laboratory, mostly from plants called mosaic or healthy, to check the experts.
- Nobody who decides may see the app's answer first.

## Before the field
1. Agree on the rules in `model/validation.json` with the experts, in writing. Do not change them after the first photo.
2. Do not change the model during the test. Photos tested with another model are not counted.
3. Ask each farmer for permission, for the photo and for teaching the app later. Use a farm code, never the farmer's name.
4. Open the app once with internet and wait for "Works without internet".
5. Practise with "Extension officer, by eye (practice)" selected. Use at least two kinds of cheap phone.

## On each farm
1. Walk the field first. Choose plants on a fixed path, for example every 10th plant. Do not pick only the clearest sick leaves.
   If you need more of a rare problem, take the next one you find.
2. The expert decides and writes it on the paper sheet (`field-sheet.html`, print it).
3. In the app: **Trust → Open the field test**. Fill in the form, then take **one** photo per plant.
4. Keep every photo, above all when the app was wrong. Undo is only for a wrong button.
5. Each evening press **Save the test file** and copy it to a second place.

The file holds photos, farm codes and the expert's name. Share it only with the test team.

## After the field
    python farm/training/validate.py file1.json file2.json

Show the output to the experts before you publish it with `--publish`.

- **Pass:** cassava answers change from "it may be" to "this looks like", for the tested problems only.
- **Fail:** the photo check turns itself off. The photos are still valuable: use them to teach the next model.
  Then test again on **new** farms. Photos used for teaching can never be used for testing.

## Who could do this with you
The Central Agricultural Research Institute (CARI) in Suakoko, Bong County, is the natural first contact. A search result says
CARI hosted a cassava virus survey across Liberia with the WAVE network. We could not open that page to confirm it, so ask.
The Ministry of Agriculture and the University of Liberia are other places to ask.

### Draft letter
> **Subject: Request to field-test a free cassava disease app with CARI**
>
> Dear Director General,
>
> I run Navo Tech Hub. We have built Navo Farm, a free phone app that checks photos of cassava leaves and works without internet.
>
> It is not yet proven in Liberia, and we do not want farmers to rely on it until it is. On photos from Ghana it was right 94% of the
> time when it named a cassava problem. On photos from India, a country it had never seen, it was right only 67% of the time.
> Liberia is also new to it.
>
> We ask for CARI's help with three things:
> 1. A plant pathologist to lead a test on about 20 farms, with about 300 photos.
> 2. Laboratory checks on some of the leaves, if possible.
> 3. A review of the farming advice in the app.
>
> We will share all results with CARI, including if the app fails, and agree together who may use the photos.
> May we meet to discuss the plan, the cost and the permissions needed?
>
> Yours sincerely,
> [Name, Navo Tech Hub, phone]
