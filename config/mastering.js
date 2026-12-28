/* 12card configuration: mastering on the main output, and levels.
 * Everything between the first { and the last } is plain JSON: edit it like a .json file.
 *
 * Mastering is a stack of slots, processed left to right: Tone → Space → Glue → Colour → Width → Limit.
 * Each slot holds one of its modules (Airwindows plugins from plugins/, by id) or is off. "defaults" sets a
 * module's starting values in that slot where they differ from the plugin's own (a reverb on the whole mix
 * should start mostly dry, not fully wet).
 * "about" is the text under a module here, where the plugin's own text is about FX 1.
 * A preset is a starting point: the slots it uses, with their module and values (by control name, 0…1).
 * Slots a preset doesn't list are off. In the app every value can be changed; the song saves the result.
 * A song remembers its preset by id. */
(globalThis.CFG12 = globalThis.CFG12 || {}).mastering =
{
  "importNormalise": {
    "target": -23,
    "peakCeiling": -3,
    "suggestAbove": -18,
    "comment": "Import: 'Normalise the level' brings a file to target LUFS (peaks no higher than peakCeiling dBFS). It is ticked by default when a file is louder than suggestAbove LUFS. Tracks recorded on the Model 12 are typically -45 to -22 LUFS."
  },

  "loudnessTargets": [
    { "lufs": null, "label": "Off" },
    { "lufs": -16,  "label": "−16 LUFS (podcasts, Apple Music)" },
    { "lufs": -14,  "label": "−14 LUFS (Spotify, YouTube)" },
    { "lufs": -10,  "label": "−10 LUFS (loud, club)" }
  ],
  "loudnessCeiling": -1,

  "slots": [
    {
      "id": "tone",
      "name": "Tone",
      "modules": [
        "Baxandall2",
        "Air3",
        "Weight"
      ]
    },
    {
      "id": "space",
      "name": "Space",
      "modules": [
        "Chamber2",
        "Galactic"
      ],
      "defaults": {
        "Chamber2": {
          "Wet": 0.12
        },
        "Galactic": {
          "Dry/Wet": 0.1
        }
      }
    },
    {
      "id": "glue",
      "name": "Glue",
      "about": {"Pressure5": "A compressor with character. Pressure is the amount, Speed the timing, Mewiness and PawClaw change how it grabs. Dry/Wet blends it with the untouched mix."},
      "modules": [
        "ButterComp2",
        "Pressure5"
      ],
      "defaults": {
        "Pressure5": {
          "Pressre": 0.3
        }
      }
    },
    {
      "id": "colour",
      "name": "Colour",
      "about": {"ToTape6": "The sound of tape: a little rounder and warmer. Input drives the tape, Soften smooths the highs, Head Bump adds low end, Flutter a slight wobble. Dry/Wet blends it with the untouched mix."},
      "modules": [
        "ToTape6",
        "Console7Buss"
      ]
    },
    {
      "id": "width",
      "name": "Width",
      "about": {"Wider": "Makes the stereo image wider or narrower (below 0 towards mono), with the centre kept solid."},
      "modules": [
        "Wider"
      ]
    },
    {
      "id": "limit",
      "name": "Limit",
      "modules": [
        "ADClip8",
        "ClipOnly2"
      ]
    }
  ],

  "presets": [
    {
      "id": "punch",
      "name": "Punch",
      "description": "Tighter, heavier low end and more impact: Weight under the kick and bass, ButterComp2 to hold it together, ADClip8 for the peaks.",
      "stack": {
        "tone": {
          "module": "Weight",
          "values": {
            "Freq": 0.45,
            "Weight": 0.35
          }
        },
        "glue": {
          "module": "ButterComp2",
          "values": {
            "Compress": 0.35
          }
        },
        "limit": {
          "module": "ADClip8",
          "values": {
            "Boost": 0.1
          }
        }
      }
    },
    {
      "id": "crystal",
      "name": "Crystal",
      "description": "Clear and open: more air on top, a slightly wider image, gentle glue.",
      "stack": {
        "tone": {
          "module": "Air3",
          "values": {
            "Air": 0.65
          }
        },
        "glue": {
          "module": "ButterComp2",
          "values": {
            "Compress": 0.2
          }
        },
        "width": {
          "module": "Wider",
          "values": {
            "Width": 0.6
          }
        },
        "limit": {
          "module": "ADClip8",
          "values": {
            "Boost": 0.05
          }
        }
      }
    },
    {
      "id": "ambience",
      "name": "Ambience",
      "description": "Puts the whole mix in a soft, airy room (Chamber2), a touch wider.",
      "stack": {
        "tone": {
          "module": "Air3",
          "values": {
            "Air": 0.56
          }
        },
        "space": {
          "module": "Chamber2",
          "values": {
            "Delay": 0.4,
            "Regen": 0.35,
            "Thick": 0.4,
            "Wet": 0.14
          }
        },
        "glue": {
          "module": "ButterComp2",
          "values": {
            "Compress": 0.15
          }
        },
        "width": {
          "module": "Wider",
          "values": {
            "Width": 0.58
          }
        },
        "limit": {
          "module": "ADClip8",
          "values": {
            "Boost": 0.05
          }
        }
      }
    },
    {
      "id": "vocal",
      "name": "Vocal",
      "description": "Brings voices forward: a little more treble, slightly leaner bass, steady compression.",
      "stack": {
        "tone": {
          "module": "Baxandall2",
          "values": {
            "Treble": 0.54,
            "Bass": 0.48
          }
        },
        "glue": {
          "module": "ButterComp2",
          "values": {
            "Compress": 0.3
          }
        },
        "limit": {
          "module": "ADClip8",
          "values": {
            "Boost": 0.05
          }
        }
      }
    },
    {
      "id": "kick",
      "name": "Kick",
      "description": "Deep weight low down and a compressor that lets the attack through, for drums that hit.",
      "stack": {
        "tone": {
          "module": "Weight",
          "values": {
            "Freq": 0.3,
            "Weight": 0.5
          }
        },
        "glue": {
          "module": "Pressure5",
          "values": {
            "Pressre": 0.35,
            "Speed": 0.35
          }
        },
        "limit": {
          "module": "ADClip8",
          "values": {
            "Boost": 0.1
          }
        }
      }
    },
    {
      "id": "wide",
      "name": "Wide",
      "description": "A wider stereo image with the centre kept solid.",
      "stack": {
        "glue": {
          "module": "ButterComp2",
          "values": {
            "Compress": 0.15
          }
        },
        "width": {
          "module": "Wider",
          "values": {
            "Width": 0.7
          }
        },
        "limit": {
          "module": "ADClip8",
          "values": {
            "Boost": 0.05
          }
        }
      }
    },
    {
      "id": "nature",
      "name": "Nature",
      "description": "Barely there: gentle glue and a clean safety clipper, for recordings that should stay as they are.",
      "stack": {
        "glue": {
          "module": "ButterComp2",
          "values": {
            "Compress": 0.1
          }
        },
        "limit": {
          "module": "ClipOnly2",
          "values": {}
        }
      }
    },
    {
      "id": "sixties",
      "name": "Sixties",
      "description": "Darker and narrower, through tape with soft highs and a bit of flutter.",
      "stack": {
        "tone": {
          "module": "Baxandall2",
          "values": {
            "Treble": 0.45,
            "Bass": 0.47
          }
        },
        "glue": {
          "module": "ButterComp2",
          "values": {
            "Compress": 0.3
          }
        },
        "colour": {
          "module": "ToTape6",
          "values": {
            "Input": 0.55,
            "Soften": 0.65,
            "Head B": 0.6,
            "Flutter": 0.4
          }
        },
        "width": {
          "module": "Wider",
          "values": {
            "Width": 0.35
          }
        },
        "limit": {
          "module": "ADClip8",
          "values": {
            "Boost": 0.05
          }
        }
      }
    },
    {
      "id": "seventies",
      "name": "Seventies",
      "description": "Warm and round: more low end, tape with a head bump, a slightly narrow image.",
      "stack": {
        "tone": {
          "module": "Baxandall2",
          "values": {
            "Treble": 0.48,
            "Bass": 0.53
          }
        },
        "glue": {
          "module": "ButterComp2",
          "values": {
            "Compress": 0.25
          }
        },
        "colour": {
          "module": "ToTape6",
          "values": {
            "Input": 0.55,
            "Soften": 0.5,
            "Head B": 0.65,
            "Flutter": 0.2
          }
        },
        "width": {
          "module": "Wider",
          "values": {
            "Width": 0.45
          }
        },
        "limit": {
          "module": "ADClip8",
          "values": {
            "Boost": 0.05
          }
        }
      }
    },
    {
      "id": "analog",
      "name": "Analog",
      "description": "The density and warmth of a console's mix buss, with gentle glue.",
      "stack": {
        "glue": {
          "module": "ButterComp2",
          "values": {
            "Compress": 0.2
          }
        },
        "colour": {
          "module": "Console7Buss",
          "values": {
            "Master": 0.9
          }
        },
        "limit": {
          "module": "ADClip8",
          "values": {
            "Boost": 0.05
          }
        }
      }
    },
    {
      "id": "vinyl",
      "name": "Vinyl",
      "description": "Softer highs, a little wobble and a narrower image, like a record (without the crackle).",
      "stack": {
        "tone": {
          "module": "Baxandall2",
          "values": {
            "Treble": 0.45,
            "Bass": 0.48
          }
        },
        "colour": {
          "module": "ToTape6",
          "values": {
            "Soften": 0.7,
            "Flutter": 0.35
          }
        },
        "width": {
          "module": "Wider",
          "values": {
            "Width": 0.4
          }
        },
        "limit": {
          "module": "ADClip8",
          "values": {
            "Boost": 0.05
          }
        }
      }
    },
    {
      "id": "tape",
      "name": "Tape",
      "description": "Through a tape machine: saturation, head bump and a touch of flutter.",
      "stack": {
        "glue": {
          "module": "ButterComp2",
          "values": {
            "Compress": 0.15
          }
        },
        "colour": {
          "module": "ToTape6",
          "values": {
            "Input": 0.6,
            "Soften": 0.55,
            "Head B": 0.6,
            "Flutter": 0.3
          }
        },
        "limit": {
          "module": "ADClip8",
          "values": {
            "Boost": 0.05
          }
        }
      }
    }
  ]
}
;
