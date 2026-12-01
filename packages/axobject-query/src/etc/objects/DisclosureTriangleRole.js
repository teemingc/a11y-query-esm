/** @type {import('../../types.js').AXObjectModelDefinition} */
const DisclosureTriangleRole = {
  relatedConcepts: [
    {
      module: 'HTML',
      concept: {
        constraints: [
          'scoped to a details element',
        ],
        name: 'summary',
      },
    },
  ],
  type: 'widget',
};

export default DisclosureTriangleRole;
