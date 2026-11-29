---
name: neo4j-course
description: Resume the step-by-step Neo4j course (migrating volley-game-central from PostgreSQL to Neo4j, with A2UI lessons in Roer's Generative UI panel). Use when the user runs /neo4j-course, or asks to continue, resume or show the Neo4j course, a course step, or its lesson, in this or a new session.
---

# Resume the Neo4j course

The course lives in `learn/` on the branch `learn/neo4j-migration`. Its `learn/README.md` is the source of truth: the plan, the
current step and its next action, how a step goes, the tooling, and the person's UI rules.

1. Check that `learn/neo4j-migration` is checked out (if not, say so and ask before switching). Read `learn/README.md` in full, the current step's brief in `learn/PLAN.md` (and its "Decisions"), and the memory note on the course if there is one.
2. Show the current step's lesson in this session's panel:
   `node learn/a2ui.mjs send step-NN --full -m "Lesson shown in a new session"`
   (NN is the README's current step, two digits). This session's panel starts empty, so it must be `--full`.
3. Tell the person, in a few lines: which step this is, its status, and the next action from the README.
   Then wait for them, unless they already asked you to go ahead.
4. While working:
   - Answer clicks from the panel by running `a2ui.mjs action` and then changing the lesson file and `send`ing it
     (an `ask` click is answered with `a2ui.mjs answer`, and briefly in the terminal).
   - Follow "How a step goes" and "Rules for the lessons" in the README.
   - Stop after the step. Update the README's Progress table and "Current step" before you finish.
5. If the panel is empty later (Roer drops views on session switches and restarts), send again with
   `--full`, or point the person at the A2UI Inspector tab's "Show in this session" button.
