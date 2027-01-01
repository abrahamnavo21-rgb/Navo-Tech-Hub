# Navo Farm

A free crop helper for farmers in Liberia. It opens in the phone's browser, works without
internet after the first visit, and says so when it is not sure.

- **Check a plant**: photo of a cassava or corn leaf, checked on the phone itself
- **Farm guide**: 19 pages on cassava, corn, tomato, rice, clean cuttings, spray safety and storage, with search and read-aloud
- **My farm**: saved checks with notes and a "look again" date
- **Ask a person**: call the farmer's own extension officer, or send the photo
- **Trust**: the test results in plain words
- **Field test**: lets plant disease experts measure the app on real farms

First visit downloads about 6 MB. After that, no data is used. No accounts, no server, no running cost
(it is part of the GitHub Pages site). Photos stay on the phone.
It needs Chrome (or another up-to-date browser) from about 2021 or later.

## What is not done yet: read this before giving it to farmers

1. **It has not been validated in Liberia.** No public set of labelled Liberian crop photos was found.
   Until a crop passes the field test, the app only says "it may be", never "this looks like".
2. **No agronomist has checked the guide.** It was written from the public sources listed on each page;
   pages marked "general good farming practice" have no single source.
   Ask CARI or the Ministry of Agriculture, then fill in `REVIEW` in `js/guide.js`.
3. **English only.** Farmers have not tried it yet. Watch a few use it before sharing it widely.

## How good is the photo check?

Measured on photos the model never saw (`model/model.json` has every number).

| Test | Photos | Said "not sure" | Right when it named a problem | Sick plants told "no problem" |
|---|---|---|---|---|
| Cassava, Ghana | 1,066 | 16% | 94% (657 of 699) | 4 of 869 |
| Corn, Ghana | 756 | 53% | 96% (342 of 356) | 0 of 746 |
| Cassava, Uganda | 629 | 56% | 93% (241 of 258) | 2 of 589 |
| **Cassava, India (country it never saw)** | 228 | 44% | **67% (56 of 84)** | 0 of 137 |
| Tomato, Ghana | 886 | 83% | 79% (119 of 151) | 0 of 816 |

- **The India row matters most.** In a new country the app is clearly worse. Liberia is new too.
- **Tomato is switched off** because it did not reach the standard. Rice has no photo check: no West African photos were found.
- **Corn:** it names only streak virus, grasshoppers and beetles. It cannot name **fall armyworm**, leaf blight or leaf spot, and it never says corn is healthy. The app tells the farmer this.
- Shown other leaves and objects as cassava or corn 2,122 times, it wrongly gave an answer 37 times.

These numbers are lower than many papers report for the same photos. Those photos were taken in bursts of the same
leaf, so a random split tests the model on leaves it has already seen. Here whole bursts are kept apart.
Two rules (a problem needs 3 separate bursts; a weak crop is switched off) were added after seeing a first test
result. Both make the app say less, but the Ghana numbers are therefore slightly less independent than they could be.

## How it decides to speak

It looks at the photo three ways. It names a problem only if the photo is clear, it looks like the chosen crop, all three
looks agree, and the score passes the line measured for that problem. Then it asks the farmer about signs on the plant.
One "No" turns the answer into "I am not sure". The rules are in `js/triage.js`.

## The field test in Liberia

**The full plan, a letter to CARI and a paper sheet are in [FIELD-TEST.md](FIELD-TEST.md).** In short:

1. A plant disease expert decides what the plant has. Then open **Trust → Open the field test** and take the photo.
   An extension officer's own answer is saved as practice and does not count.
   The app shows its own answer only afterwards.
2. They press **Save the test file** and send you the file. It contains the photos and the tester's name.
3. Join all files: `python farm/training/validate.py file1.json file2.json`
4. If the result is right, add `--publish`, run `npm run stamp-farm`, and publish the site.

A crop passes with at least 150 photos from 10 farms, at most 5 of the same problem per farm, 50 named answers, a lowest
believable accuracy of 80%, and at most 10% of sick plants missed (highest believable). If it fails, its photo check
turns itself off. Results count only for the exact model that was tested. Agree on the rules in
`model/validation.json` with an agronomist **before** the test, not after.

The photos collected are also what is needed to teach the next model about Liberia.

## Changing things

| Task | How |
|---|---|
| Change advice | Edit `js/guide.js`. Never add spray names or doses |
| After any change in `farm/` | `npm run stamp-farm`, or phones keep the old copy |
| Run the tests | `node --test tests/farm.test.js` |
| Train again | In `farm/training/`: `pip install -r requirements.txt`, `sh download.sh DATA`, `python data.py DATA WORK`, `python train.py WORK 8`, `python evaluate.py WORK`, `python examples.py WORK`, then stamp. About 30 minutes on a laptop |

## Photos and licences

- CCMT, Ghana: Mensah and others, 2023, doi 10.17632/bwh3zbpkpv.1, CC BY 4.0. The pictures in `tests/farm-photos` come from here, except one object from Imagenette
- Cassava, Uganda: Mwebaze and others, 2019, Makerere University. **The copy used states no licence.** Ask Makerere before any commercial use of the model
- Cassava, India: Divyanth and others, 2021, doi 10.17632/3832tx2cb2.1, CC BY 4.0 (testing only)
- Beans, Makerere AI Lab, MIT (testing only). Imagenette (teaching it what is not a crop)
- Starting model: MobileNetV4 from `timm`. Runs with ONNX Runtime Web (MIT)
