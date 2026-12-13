// Frozen native form metadata from deployed 053d001. Changes require a new compatibility epoch.
export const LEGACY_UNIFORM_FIELDS = [
  {
    "key": "w",
    "type": "number",
    "value": "300",
    "min": "50",
    "max": "2000",
    "step": "1"
  },
  {
    "key": "d",
    "type": "number",
    "value": "520",
    "min": "50",
    "max": "2000",
    "step": "1"
  },
  {
    "key": "h",
    "type": "number",
    "value": "240",
    "min": "50",
    "max": "2000",
    "step": "1"
  },
  {
    "key": "front",
    "type": "number",
    "value": "0",
    "min": "0",
    "max": "500",
    "step": "1"
  },
  {
    "key": "canD",
    "type": "number",
    "value": "66",
    "min": "20",
    "max": "200",
    "step": "0.1"
  },
  {
    "key": "canL",
    "type": "number",
    "value": "122.5",
    "min": "40",
    "max": "400",
    "step": "0.1"
  },
  {
    "key": "bedX",
    "type": "number",
    "value": "256",
    "min": "50",
    "max": "1000",
    "step": "1"
  },
  {
    "key": "bedY",
    "type": "number",
    "value": "256",
    "min": "50",
    "max": "1000",
    "step": "1"
  },
  {
    "key": "bedZ",
    "type": "number",
    "value": "256",
    "min": "50",
    "max": "1000",
    "step": "1"
  },
  {
    "key": "cascade",
    "type": "checkbox",
    "value": "on",
    "checked": true
  },
  {
    "key": "cover",
    "type": "checkbox",
    "value": "on",
    "checked": true
  },
  {
    "key": "rearLoad",
    "type": "checkbox",
    "value": "on",
    "checked": false
  },
  {
    "key": "stackable",
    "type": "select-one",
    "value": "off",
    "options": [
      "on",
      "off"
    ]
  },
  {
    "key": "left",
    "type": "select-one",
    "value": "tongue",
    "options": [
      "tongue",
      "socket",
      "none"
    ]
  },
  {
    "key": "right",
    "type": "select-one",
    "value": "socket",
    "options": [
      "tongue",
      "socket",
      "none"
    ]
  },
  {
    "key": "solid",
    "type": "checkbox",
    "value": "on",
    "checked": false
  },
  {
    "key": "design",
    "type": "select-one",
    "value": "standard",
    "options": [
      "standard",
      "minimal"
    ]
  },
  {
    "key": "pattern",
    "type": "select-one",
    "value": "hex",
    "options": [
      "hex",
      "circle",
      "kumiko",
      "slat",
      "breeze"
    ]
  },
  {
    "key": "base",
    "type": "select-one",
    "value": "flat",
    "options": [
      "flat",
      "feet",
      "gridfinity"
    ]
  },
  {
    "key": "magnets",
    "type": "checkbox",
    "value": "on",
    "checked": false
  },
  {
    "key": "across",
    "type": "select-one",
    "value": "centre",
    "options": [
      "left",
      "centre",
      "right"
    ]
  },
  {
    "key": "along",
    "type": "select-one",
    "value": "centre",
    "options": [
      "front",
      "centre",
      "back"
    ]
  },
  {
    "key": "hexR",
    "type": "number",
    "value": "13",
    "min": "6",
    "max": "20",
    "step": "0.5"
  },
  {
    "key": "hexAuto",
    "type": "checkbox",
    "value": "on",
    "checked": true
  },
  {
    "key": "slope",
    "type": "number",
    "value": "3",
    "min": "0",
    "max": "10",
    "step": "0.5"
  },
  {
    "key": "lipGap",
    "type": "range",
    "value": "5",
    "min": "0",
    "max": "20",
    "step": "1"
  },
  {
    "key": "fit",
    "type": "range",
    "value": "0",
    "min": "-0.2",
    "max": "0.3",
    "step": "0.05"
  }
];
// Freeze metadata without changing its recorded native values.
for (const field of LEGACY_UNIFORM_FIELDS) {
  if (field.options) Object.freeze(field.options);
  Object.freeze(field);
}
Object.freeze(LEGACY_UNIFORM_FIELDS);
