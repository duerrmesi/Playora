import * as battleship from './battleship.js';
import * as wordle from './wordle.js';
import * as codebreaker from './codebreaker.js';
import * as codenames from './codenames.js';
import * as dots from './dots.js';
import * as sim from './sim.js';
import * as sprouts from './sprouts.js';
import * as kakao from './kakao.js';

export const GAMES = {
  battleship,
  wordle,
  codebreaker,
  codenames,
  dots,
  sim,
  sprouts,
  kakao,
};

export const GAME_LIST = [
  battleship.meta,
  wordle.meta,
  codebreaker.meta,
  codenames.meta,
  dots.meta,
  sim.meta,
  sprouts.meta,
  kakao.meta,
];

export function getGameModule(gameId) {
  return GAMES[gameId] || null;
}
