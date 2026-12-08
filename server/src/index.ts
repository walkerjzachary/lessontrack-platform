import { createApp } from "./app";
import { createDb } from "./db";

const app = createApp(createDb(process.env.DB_FILE ?? "lessontrack.db"));
app.listen(3001, () => console.log("LessonTrack API on http://localhost:3001"));
