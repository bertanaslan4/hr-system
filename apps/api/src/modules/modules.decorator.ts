import { SetMetadata } from '@nestjs/common';
import type { ModuleKey } from './module-keys.js';

export const REQUIRED_MODULE = 'requiredModule';

// Denetleyici ya da uç nokta, şirkette bu modül açık değilse erişilemez.
export const RequireModule = (key: ModuleKey) => SetMetadata(REQUIRED_MODULE, key);
