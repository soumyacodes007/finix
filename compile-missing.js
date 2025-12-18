#!/usr/bin/env node

import { execSync } from 'child_process';
import { existsSync, mkdirSync, readdirSync, statSync } from 'fs';
import { join, dirname } from 'path';

const sourceDir = 'src';
const outputDir = '.motia/compiled';

function compileFile(filePath) {
  try {
    console.log(`Compiling ${filePath}...`);
    execSync(`npx tsc ${filePath} --outDir ${outputDir} --module esnext --target es2022 --moduleResolution bundler --allowImportingTsExtensions false --skipLibCheck true --declaration false`, {
      stdio: 'inherit'
    });
  } catch (error) {
    console.error(`Failed to compile ${filePath}:`, error.message);
  }
}

function moveCompiledFiles() {
  const compiledServicesDir = join(outputDir, 'services');
  const compiledUtilsDir = join(outputDir, 'utils');
  const compiledTypesDir = join(outputDir, 'types');
  
  const targetServicesDir = join(outputDir, 'src', 'services');
  const targetUtilsDir = join(outputDir, 'src', 'utils');
  const targetTypesDir = join(outputDir, 'src', 'types');

  // Move services
  if (existsSync(compiledServicesDir)) {
    const services = readdirSync(compiledServicesDir);
    for (const service of services) {
      const srcPath = join(compiledServicesDir, service);
      const destPath = join(targetServicesDir, service);
      
      if (statSync(srcPath).isDirectory()) {
        if (!existsSync(destPath)) {
          mkdirSync(destPath, { recursive: true });
        }
        try {
          execSync(`Copy-Item "${srcPath}/*" "${destPath}/" -Force`, { shell: 'powershell' });
          console.log(`Moved ${service} service files`);
        } catch (error) {
          console.error(`Failed to move ${service}:`, error.message);
        }
      }
    }
  }

  // Move utils
  if (existsSync(compiledUtilsDir)) {
    try {
      execSync(`Copy-Item "${compiledUtilsDir}/*" "${targetUtilsDir}/" -Force`, { shell: 'powershell' });
      console.log('Moved utils files');
    } catch (error) {
      console.error('Failed to move utils:', error.message);
    }
  }

  // Move types
  if (existsSync(compiledTypesDir)) {
    try {
      execSync(`Copy-Item "${compiledTypesDir}/*" "${targetTypesDir}/" -Force`, { shell: 'powershell' });
      console.log('Moved types files');
    } catch (error) {
      console.error('Failed to move types:', error.message);
    }
  }
}

// Compile all TypeScript files in services, utils, and types
const serviceDirs = ['services', 'utils', 'types'];

for (const dir of serviceDirs) {
  const fullDir = join(sourceDir, dir);
  if (existsSync(fullDir)) {
    function compileDirectory(dirPath) {
      const items = readdirSync(dirPath);
      for (const item of items) {
        const itemPath = join(dirPath, item);
        const stat = statSync(itemPath);
        
        if (stat.isDirectory()) {
          compileDirectory(itemPath);
        } else if (item.endsWith('.ts') && !item.endsWith('.d.ts')) {
          compileFile(itemPath);
        }
      }
    }
    
    compileDirectory(fullDir);
  }
}

// Move compiled files to correct locations
moveCompiledFiles();

console.log('Compilation complete!');