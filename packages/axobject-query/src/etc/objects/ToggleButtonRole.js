/** @type {import('../../types.js').AXObjectModelDefinition} */
const ToggleButtonRole = {
  relatedConcepts: [
    {
      module: 'ARIA',
      concept: {
        attributes: [
          {
            name: 'aria-pressed',
          },
        ],
      },
    },
  ],
  type: 'widget',
};

export default ToggleButtonRole;
