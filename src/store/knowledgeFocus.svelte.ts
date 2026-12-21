// What the user is looking at on the knowledge page: one knowledge base and (optionally) one node.
// The editor, the graph view, its details panel and the hierarchy tree all read and write this, so
// picking something in one place shows it in the others.
class KnowledgeFocus {
	label = $state('');
	node = $state('');

	/** Switch knowledge base. A node belongs to one base, so the node selection is dropped. */
	setLabel(label: string) {
		if (label === this.label) return;
		this.label = label;
		this.node = '';
	}

	setNode(node: string) {
		this.node = node;
	}
}

export const knowledgeFocus = new KnowledgeFocus();
