import { createApp } from "./app";
import { createDb } from "./db";

const app = createApp(createDb());
app.listen(3001, () => console.log("LessonTrack API on http://localhost:3001"));
