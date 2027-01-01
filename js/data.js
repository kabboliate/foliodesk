/* FolioDesk data config.
   BAUST values below are copied exactly from Kabbo's original Google AI
   Studio app (src/data/baustDefaultTemplate.ts): university name, template
   name, header lines, heading, box headings, signature line and the
   department option strings that print on the cover. Do not "improve"
   these strings — the cover must match the original exactly.
   To add a university: add one entry with its own exact cover data. */
window.FOLIODESK_DATA = {
  universities: [
    {
      id: "baust",
      shortName: "BAUST",
      name: "Bangladesh Army University of Science and Technology (BAUST), Saidpur",
      crest: "assets/baust-logo.png",
      crestAlt: "University emblem",
      universityLines: [
        "Bangladesh Army University of Science",
        "and Technology (BAUST), Saidpur"
      ],
      headingText: "Assignment",
      submittedByHeading: "Submitted By",
      submittedToHeading: "Submitted To",
      signature: "......................................................",
      templates: [{ id: "baust-assignment-v1", name: "Assignment Cover Page" }],
      departments: [
        { slug: "english", short: "ENG", name: "English" },
        { slug: "cse", short: "CSE", name: "Computer Science and Engineering (CSE)" },
        { slug: "eee", short: "EEE", name: "Electrical and Electronic Engineering (EEE)" },
        { slug: "me", short: "ME", name: "Mechanical Engineering (ME)" },
        { slug: "ipe", short: "IPE", name: "Industrial and Production Engineering (IPE)" },
        { slug: "ce", short: "CE", name: "Civil Engineering (CE)" },
        { slug: "bba", short: "BBA", name: "Business Administration (BBA)" },
        { slug: "ais", short: "AIS", name: "Accounting and Information Systems (AIS)" },
        { slug: "economics", short: "ECON", name: "Economics" },
        { slug: "math", short: "MATH", name: "Mathematics" },
        { slug: "physics", short: "PHY", name: "Physics" },
        { slug: "chemistry", short: "CHEM", name: "Chemistry" },
        { slug: "law", short: "LAW", name: "Law" },
        { slug: "sociology", short: "SOC", name: "Sociology" }
      ]
    }
  ]
};
