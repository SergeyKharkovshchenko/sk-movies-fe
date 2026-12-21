// What the user is looking at on the knowledge page: one knowledge base and (optionally) one node.
// The editor, the graph view, its details panel and the hierarchy tree all read and write this, so
// picking something in one place shows it in the others. The knowledge base is chosen once, in the
// picker above them.
class KnowledgeFocus {
	/** Every knowledge base that exists, as loaded by the picker. */
	labels = $state<string[]>([]);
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

	/** Store the loaded list; if the current base is gone (or none was chosen), take the first. */
	setLabels(labels: string[]) {
		this.labels = labels;
		if (!labels.includes(this.label)) this.setLabel(labels[0] ?? '');
	}
}

export const knowledgeFocus = new KnowledgeFocus();
