const LocalVision = require("./local-vision");
const { instructions } = require("./realtime");
const { runCli } = require("./cli");

// The CLI only proposes a plan as text. Desktop actions stay in Opensky's
// validated act() path, so a CLI cannot run shell commands or use its own tools.
class CliVision extends LocalVision {
  constructor(_, callbacks, run = runCli) {
    super(_, callbacks);
    this.run = run;
    this.verify = async () => {};
  }
  async complete(messages, point, signal) {
    const user = [...messages].reverse().find((m) => m.role === "user");
    const content = user?.content;
    const text =
      typeof content === "string"
        ? content
        : Array.isArray(content)
          ? content
              .filter((part) => part.type === "text")
              .map((part) => part.text)
              .join("\n")
          : "";
    const prompt = [
      instructions,
      "Do not call tools, run shell commands or edit files. Reply with your plan only.",
      'Reply with JSON only: {"answer":"short final answer","steps":[...]}.',
      point
        ? "Return one [x,y] pair only, normalized 0 to 1000 from the top left."
        : "",
      "User preferences: " + (this.preferences || ""),
      "User request: " + (text || "Continue"),
    ]
      .filter(Boolean)
      .join("\n");
    return this.run({
      provider: this.provider,
      model: this.model,
      prompt,
      image: user?.images?.[0],
      point,
      signal,
    });
  }
}
module.exports = CliVision;
