import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// 試験ごとに、描いたものを片付ける。
afterEach(() => cleanup());
