import { beforeEach, describe, expect, it } from 'vitest';
import { knowledgeFocus } from './knowledgeFocus.svelte';

describe('knowledgeFocus', () => {
	beforeEach(() => {
		knowledgeFocus.label = '';
		knowledgeFocus.node = '';
	});

	it('remembers the selected node', () => {
		knowledgeFocus.setLabel('coffee');
		knowledgeFocus.setNode('Espresso');
		expect(knowledgeFocus.label).toBe('coffee');
		expect(knowledgeFocus.node).toBe('Espresso');
	});

	it('drops the node when the knowledge base changes', () => {
		knowledgeFocus.setLabel('coffee');
		knowledgeFocus.setNode('Espresso');
		knowledgeFocus.setLabel('cube-bikes');
		expect(knowledgeFocus.node).toBe('');
	});

	it('keeps the node when the same knowledge base is set again', () => {
		knowledgeFocus.setLabel('coffee');
		knowledgeFocus.setNode('Espresso');
		knowledgeFocus.setLabel('coffee');
		expect(knowledgeFocus.node).toBe('Espresso');
	});
});
