import request from "supertest";
import type { Express } from "express";

export async function loggedInAgent(
  app: Express,
  email = "teacher@example.com"
) {
  const agent = request.agent(app);
  const res = await agent
    .post("/auth/register")
    .send({ email, password: "correct-horse-battery" });
  if (res.status !== 201) throw new Error(`register failed: ${res.status}`);
  return agent;
}
