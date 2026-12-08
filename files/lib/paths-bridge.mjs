// refresh.mjs 가 paths 를 부르는 얇은 다리 (순환 참조를 피하려고 따로 둔다).
import * as p from './paths.mjs';
export const paths = p;
