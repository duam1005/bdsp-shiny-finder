Third-party notices
===================

This project (GPL-3.0-or-later) contains code ported from the projects below.

1. Project_Xs — https://github.com/papajefe/Project_Xs (fork of https://github.com/Lincoln-LM/Project_Xs)
   Ported: src/xorshift.py, src/calc.py, src/rngtool.py (recov, reidentify*), player_blink_gui.py timeline,
   configs/config_starter.json delay values. Files: src/core/xorshift.ts, src/core/recover.ts,
   src/core/starterTimeline.ts, src/vision/blinkDetector.ts

MIT License

Copyright (c) 2021 niart120

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


2. PokeFinder — https://github.com/Admiral-Fish/PokeFinder (GPL-3.0), Copyright (C) 2017-2024 Admiral_Fish, bumba, EzPzStreamz
   Ported: Core/RNG/Xorshift.cpp, Core/Gen8/Generators/StaticGenerator8.cpp, Core/RNG/RNGList.hpp, Core/Util/Utilities.hpp.
   Data: starter templates (EncounterTableGenerator Gen8/encounters.json), gender ratios (personal_bdsp.bin).
   Files: src/core/xorshift.ts, src/core/static8.ts, src/core/species.ts

3. PokemonRNGTools — https://github.com/ShinySylveon04/PokemonRNGTools (GPL-3.0)
   Used for cross-checking (test vectors in tests/xorshift.test.ts and tests/static8.test.ts).

Pokémon is a trademark of Nintendo / Creatures Inc. / GAME FREAK inc. This is an unofficial tool.
